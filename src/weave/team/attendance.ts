'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import {
  canManagePeople, canRecordAttendance, deriveDayStanding, employmentStatusOf,
  isWorkingDay, minutesOf, monthlySummary,
  type AttendanceRecord, type AttendanceStatus, type DayStanding,
  type WorkSchedule,
} from './shape';
import { departments, team, teamActivity } from './actions';

/**
 * Attendance: schedules, recording, corrections and history.
 *
 * A record is written when something happens — a check-in, a checkout, a
 * manager's manual entry. Everything else is DERIVED at read time from the
 * employee's schedule: late from start plus grace, absent only once a
 * working day has passed with no record, not-checked-in before that.
 * Corrections never overwrite silently: the previous values are preserved
 * in attendance_corrections beside who corrected them and why.
 */

const SCHEDULE_SELECT = 'id, name, days, start_time, end_time, grace_minutes, status';

type ScheduleRow = {
  id: string; name: string; days: number[]; start_time: string; end_time: string;
  grace_minutes: number; status: 'active' | 'inactive';
};

function scheduleOf(row: ScheduleRow | null): WorkSchedule | null {
  if (!row || row.status !== 'active') return null;
  return {
    id: row.id, name: row.name, days: row.days,
    startTime: row.start_time, endTime: row.end_time,
    graceMinutes: row.grace_minutes, status: row.status,
  };
}

/*
 * Organisation timezone: attendance dates and lateness are read in the
 * organisation's configured zone, falling back to the server's own zone
 * when none is configured. Wall-clock schedule times live in that zone.
 */
async function orgTimezone(studioId: string): Promise<string> {
  const { data } = await db.from('studios')
    .select('timezone')
    .eq('id', studioId)
    .maybeSingle();
  const tz = (data as { timezone: string | null } | null)?.timezone;
  return tz && Intl.supportedValuesOf('timeZone').includes(tz)
    ? tz
    : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function zonedParts(tz: string, iso: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute') };
}

function todayIn(tz: string): string {
  const p = zonedParts(tz, new Date().toISOString());
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function dateIn(tz: string, iso: string): string {
  const p = zonedParts(tz, iso);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function minutesIn(tz: string, iso: string): number {
  const p = zonedParts(tz, iso);
  return p.hour * 60 + p.minute;
}

/** The instant a wall-clock time on a date means in the organisation's zone. */
function zonedIso(tz: string, date: string, clock: string): string {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = clock.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // Offset of the zone at that instant, from its own wall-clock reading:
  // what the wall says there, read as UTC, minus the instant itself.
  const wall = zonedParts(tz, new Date(guess).toISOString());
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  const offset = wallAsUtc - guess;
  return new Date(guess - offset).toISOString();
}

async function recordEvent(
  studioId: string, actorId: string, subjectId: string, action: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await db.from('events').insert({
    studio_id: studioId, subject_type: 'attendance', subject_id: subjectId,
    action, actor_id: actorId, payload,
  });
}

function requireRecorder(role: string, selfId?: string, personId?: string): void {
  if (canRecordAttendance(role as never)) return;
  if (selfId && personId && selfId === personId) return;
  throw new Error('Not permitted');
}

function validScheduleInput(input: {
  name?: string; days?: number[]; startTime?: string; endTime?: string; graceMinutes?: number;
}): { name: string; days: number[]; start_time: string; end_time: string; grace_minutes: number } {
  const name = input.name?.trim() ?? '';
  if (!name) throw new Error('Give the schedule a name.');
  const days = [...new Set(input.days ?? [])].sort((a, b) => a - b);
  if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    throw new Error('Select at least one working day.');
  }
  const start = input.startTime ?? '';
  const end = input.endTime ?? '';
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timeRe.test(start) || !timeRe.test(end)) throw new Error('Enter valid start and end times.');
  if (minutesOf(end) <= minutesOf(start)) throw new Error('End time must be after start time.');
  const grace = input.graceMinutes ?? 15;
  if (!Number.isInteger(grace) || grace < 0) throw new Error('Grace period must be zero or more minutes.');
  return { name, days, start_time: start, end_time: end, grace_minutes: grace };
}

export async function workSchedules(): Promise<WorkSchedule[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('work_schedules')
    .select(SCHEDULE_SELECT)
    .eq('studio_id', who.studioId)
    .order('name', { ascending: true });

  if (error) {
    console.error('Failed to read work schedules:', error);
    return [];
  }
  return ((data ?? []) as unknown as ScheduleRow[]).map((row) => scheduleOf(row)!).filter(Boolean);
}

export async function createWorkSchedule(input: {
  name: string; days: number[]; startTime: string; endTime: string; graceMinutes?: number;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (!canManagePeople(who.systemRole as never)) throw new Error('Not permitted');
  const fields = validScheduleInput(input);

  const { data, error } = await db.from('work_schedules').insert({
    studio_id: who.studioId, ...fields,
  }).select('id').single();
  if (error || !data) {
    console.error('Could not create work schedule:', error);
    throw new Error('Could not create that schedule');
  }

  await recordEvent(who.studioId, who.personId, data.id, 'schedule_created', { name: fields.name });
  revalidatePath('/team/attendance');
  return { id: data.id };
}

export async function updateWorkSchedule(input: {
  id: string; name: string; days: number[]; startTime: string; endTime: string; graceMinutes?: number;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (!canManagePeople(who.systemRole as never)) throw new Error('Not permitted');
  const fields = validScheduleInput(input);

  const { error } = await db.from('work_schedules')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not save that schedule');

  await recordEvent(who.studioId, who.personId, input.id, 'schedule_amended', { name: fields.name });
  revalidatePath('/team/attendance');
}

export async function setWorkScheduleStatus(input: { id: string; status: 'active' | 'inactive' }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (!canManagePeople(who.systemRole as never)) throw new Error('Not permitted');

  const { error } = await db.from('work_schedules')
    .update({ status: input.status, updated_at: new Date().toISOString() })
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  await recordEvent(
    who.studioId, who.personId, input.id,
    input.status === 'inactive' ? 'schedule_deactivated' : 'schedule_activated', {},
  );
  revalidatePath('/team/attendance');
}

/* ---- Reading one day ------------------------------------------------------- */

export type AttendanceRow = {
  personId: string;
  name: string;
  employeeCode: string | null;
  departmentId: string | null;
  departmentName: string | null;
  positionTitle: string | null;
  scheduledStart: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: DayStanding;
  recordId: string | null;
  suspended: boolean;
  canRecord: boolean;
};

type EmployeeRow = {
  id: string; name: string; employee_code: string | null;
  department_id: string | null; suspended_at: string | null;
  department: { name: string } | null;
  position: { title: string } | null;
  schedule: ScheduleRow | null;
};

const EMPLOYEE_SELECT =
  'id, name, employee_code, department_id, suspended_at, '
  + 'department:departments!people_department_id_fkey(name), position:positions!people_position_id_fkey(title), '
  + 'schedule:work_schedules!people_work_schedule_id_fkey(days, start_time, end_time, grace_minutes, status, name, id)';

async function employeesOf(studioId: string, date: string): Promise<EmployeeRow[]> {
  const { data, error } = await db.from('people')
    .select(EMPLOYEE_SELECT)
    .eq('studio_id', studioId)
    .not('joined_at', 'is', null)
    .is('left_at', null)
    .lte('joined_at', `${date}T23:59:59`)
    .order('name', { ascending: true });
  if (error) {
    console.error('Failed to read employees for attendance:', error);
    return [];
  }
  return (data ?? []) as unknown as EmployeeRow[];
}

export async function attendanceForDate(
  date: string,
  opts: { departmentId?: string | null } = {},
): Promise<AttendanceRow[]> {
  const who = await whoIsAsking();
  if (!who) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];

  const [{ data: records }, employees] = await Promise.all([
    db.from('attendances')
      .select('id, person_id, check_in_at, check_out_at, status')
      .eq('studio_id', who.studioId)
      .eq('work_date', date),
    employeesOf(who.studioId, date),
  ]);

  const byPerson = new Map<string, AttendanceRecord>();
  for (const row of (records ?? []) as {
    id: string; person_id: string; check_in_at: string | null; check_out_at: string | null; status: AttendanceStatus;
  }[]) {
    byPerson.set(row.person_id, {
      id: row.id, personId: row.person_id, date,
      checkInAt: row.check_in_at, checkOutAt: row.check_out_at, status: row.status,
    });
  }

  const tz = await orgTimezone(who.studioId);
  const today = todayIn(tz);
  const nowMinutes = minutesIn(tz, new Date().toISOString());
  const canRecord = canRecordAttendance(who.systemRole as never);

  return employees
    .filter((e) => !opts.departmentId || e.department_id === opts.departmentId)
    .map((employee) => {
      const schedule = scheduleOf(employee.schedule);
      const record = byPerson.get(employee.id) ?? null;
      return {
        personId: employee.id,
        name: employee.name,
        employeeCode: employee.employee_code,
        departmentId: employee.department_id,
        departmentName: employee.department?.name ?? null,
        positionTitle: employee.position?.title ?? null,
        scheduledStart: schedule && isWorkingDay(schedule, date) ? schedule.startTime : null,
        checkInAt: record?.checkInAt ?? null,
        checkOutAt: record?.checkOutAt ?? null,
        status: deriveDayStanding({
          schedule, date, today, nowMinutes,
          recordStatus: record?.status ?? null,
          suspended: Boolean(employee.suspended_at),
        }),
        recordId: record?.id ?? null,
        suspended: Boolean(employee.suspended_at),
        canRecord: canRecord || who.personId === employee.id,
      };
    });
}

/* ---- Recording -------------------------------------------------------------- */

async function employeeForRecording(studioId: string, personId: string) {
  const { data } = await db.from('people')
    .select('id, name, joined_at, left_at, suspended_at, schedule:work_schedules!people_work_schedule_id_fkey(days, start_time, end_time, grace_minutes, status, name, id)')
    .eq('id', personId).eq('studio_id', studioId)
    .not('joined_at', 'is', null)
    .maybeSingle();
  return (data ?? null) as (EmployeeRow & { joined_at: string; left_at: string | null }) | null;
}

function storedStatusForCheckIn(schedule: WorkSchedule | null, atIso: string, tz: string): AttendanceStatus {
  if (!schedule) return 'present';
  return minutesIn(tz, atIso) > minutesOf(schedule.startTime) + schedule.graceMinutes ? 'late' : 'present';
}

async function attendanceOn(studioId: string, personId: string, date: string) {
  const { data } = await db.from('attendances')
    .select('id, check_in_at, check_out_at, status')
    .eq('studio_id', studioId)
    .eq('person_id', personId)
    .eq('work_date', date)
    .maybeSingle();
  return (data ?? null) as {
    id: string; check_in_at: string | null; check_out_at: string | null; status: AttendanceStatus;
  } | null;
}

export async function recordCheckIn(input: { personId: string; at?: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireRecorder(who.systemRole, who.personId, input.personId);

  const employee = await employeeForRecording(who.studioId, input.personId);
  if (!employee || employee.left_at) throw new Error('Employee not found.');
  if (employee.suspended_at) throw new Error('That employee is suspended.');

  const tz = await orgTimezone(who.studioId);
  const atIso = input.at && !Number.isNaN(Date.parse(input.at)) ? new Date(input.at).toISOString() : new Date().toISOString();
  const date = dateIn(tz, atIso);
  const existing = await attendanceOn(who.studioId, input.personId, date);
  if (existing?.check_in_at) throw new Error('Already checked in for that day.');

  const schedule = scheduleOf(employee.schedule);
  const status = storedStatusForCheckIn(schedule, atIso, tz);

  let attendanceId = existing?.id;
  if (existing) {
    const { error } = await db.from('attendances')
      .update({
        check_in_at: atIso,
        status: existing.status === 'half-day' || existing.status === 'on-leave' ? existing.status : status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id).eq('studio_id', who.studioId);
    if (error) throw new Error('Could not record that check-in');
  } else {
    const { data, error } = await db.from('attendances').insert({
      studio_id: who.studioId, person_id: input.personId, work_date: date,
      check_in_at: atIso, status, created_by: who.personId,
    }).select('id').single();
    if (error || !data) throw new Error('Could not record that check-in');
    attendanceId = data.id;
  }

  await recordEvent(who.studioId, who.personId, attendanceId!, 'checked_in', {
    personId: input.personId, personName: employee.name, date,
  });
  revalidatePath('/team/attendance');
  revalidatePath(`/team/${input.personId}`);
}

export async function recordCheckOut(input: { personId: string; at?: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireRecorder(who.systemRole, who.personId, input.personId);

  const employee = await employeeForRecording(who.studioId, input.personId);
  if (!employee || employee.left_at) throw new Error('Employee not found.');

  const tz = await orgTimezone(who.studioId);
  const atIso = input.at && !Number.isNaN(Date.parse(input.at)) ? new Date(input.at).toISOString() : new Date().toISOString();
  const date = dateIn(tz, atIso);
  const existing = await attendanceOn(who.studioId, input.personId, date);
  if (!existing?.check_in_at) throw new Error('Check in first.');
  if (existing.check_out_at) throw new Error('Already checked out for that day.');

  const { error } = await db.from('attendances')
    .update({ check_out_at: atIso, updated_at: new Date().toISOString() })
    .eq('id', existing.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not record that check-out');

  await recordEvent(who.studioId, who.personId, existing.id, 'checked_out', {
    personId: input.personId, personName: employee.name, date,
  });
  revalidatePath('/team/attendance');
  revalidatePath(`/team/${input.personId}`);
}



export async function recordManual(input: {
  personId: string;
  date: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status?: AttendanceStatus | null;
  reason?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (!canRecordAttendance(who.systemRole as never)) throw new Error('Not permitted');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Enter a valid date.');

  const employee = await employeeForRecording(who.studioId, input.personId);
  if (!employee || employee.left_at) throw new Error('Employee not found.');

  const tz = await orgTimezone(who.studioId);
  const checkInAt = input.checkIn ? zonedIso(tz, input.date, input.checkIn) : null;
  const checkOutAt = input.checkOut ? zonedIso(tz, input.date, input.checkOut) : null;
  if (checkInAt && checkOutAt && checkOutAt < checkInAt) throw new Error('Check-out must be after check-in.');

  const schedule = scheduleOf(employee.schedule);
  const status: AttendanceStatus = input.status
    ?? (checkInAt ? storedStatusForCheckIn(schedule, checkInAt, tz) : 'present');

  const existing = await attendanceOn(who.studioId, input.personId, input.date);
  if (existing) {
    const reason = input.reason?.trim();
    if (!reason) throw new Error('A reason is required to change a recorded day.');
    await applyCorrection(who, existing.id, {
      checkInAt: checkInAt ?? existing.check_in_at,
      checkOutAt: checkOutAt ?? existing.check_out_at,
      status,
    }, reason, employee.name);
    return;
  }

  const { data, error } = await db.from('attendances').insert({
    studio_id: who.studioId, person_id: input.personId, work_date: input.date,
    check_in_at: checkInAt, check_out_at: checkOutAt, status, created_by: who.personId,
  }).select('id').single();
  if (error || !data) throw new Error('Could not record that attendance');

  await recordEvent(who.studioId, who.personId, data.id, 'recorded', {
    personId: input.personId, personName: employee.name, date: input.date, status,
  });
  revalidatePath('/team/attendance');
  revalidatePath(`/team/${input.personId}`);
}

async function applyCorrection(
  who: { studioId: string; personId: string },
  attendanceId: string,
  next: { checkInAt: string | null; checkOutAt: string | null; status: AttendanceStatus },
  reason: string,
  personName: string,
): Promise<void> {
  const { data } = await db.from('attendances')
    .select('person_id, work_date, check_in_at, check_out_at, status')
    .eq('id', attendanceId).eq('studio_id', who.studioId)
    .maybeSingle();
  const current = data as {
    person_id: string; work_date: string;
    check_in_at: string | null; check_out_at: string | null; status: AttendanceStatus;
  } | null;
  if (!current) throw new Error('Attendance record not found.');

  const previous = { checkInAt: current.check_in_at, checkOutAt: current.check_out_at, status: current.status };
  await db.from('attendance_corrections').insert({
    studio_id: who.studioId,
    attendance_id: attendanceId,
    person_id: current.person_id,
    previous,
    next,
    corrected_by: who.personId,
    reason,
  });

  const { error } = await db.from('attendances')
    .update({
      check_in_at: next.checkInAt,
      check_out_at: next.checkOutAt,
      status: next.status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', attendanceId).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not correct that record');

  await recordEvent(who.studioId, who.personId, attendanceId, 'corrected', {
    personId: current.person_id, personName, date: current.work_date, reason, previous, next,
  });
  revalidatePath('/team/attendance');
  revalidatePath(`/team/${current.person_id}`);
}

export async function correctAttendance(input: {
  attendanceId: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status: AttendanceStatus;
  reason: string;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (!canRecordAttendance(who.systemRole as never)) throw new Error('Not permitted');

  const reason = input.reason.trim();
  if (!reason) throw new Error('A reason is required to correct a record.');

  const { data } = await db.from('attendances')
    .select('work_date, person_id')
    .eq('id', input.attendanceId).eq('studio_id', who.studioId)
    .maybeSingle();
  const row = data as { work_date: string; person_id: string } | null;
  if (!row) throw new Error('Attendance record not found.');

  const employee = await employeeForRecording(who.studioId, row.person_id);
  const tz = await orgTimezone(who.studioId);
  await applyCorrection(who, input.attendanceId, {
    checkInAt: input.checkIn ? zonedIso(tz, row.work_date, input.checkIn) : null,
    checkOutAt: input.checkOut ? zonedIso(tz, row.work_date, input.checkOut) : null,
    status: input.status,
  }, reason, employee?.name ?? 'Employee');
}

/* ---- History and summaries --------------------------------------------------- */

export type AttendanceHistoryRow = {
  id: string;
  personId: string;
  personName: string;
  departmentName: string | null;
  date: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: AttendanceStatus;
};

export async function attendanceHistory(input: {
  personId?: string | null;
  departmentId?: string | null;
  from: string;
  to: string;
  status?: AttendanceStatus | null;
}): Promise<AttendanceHistoryRow[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  let query = db.from('attendances')
    .select('id, person_id, work_date, check_in_at, check_out_at, status, '
      + 'person:people!attendances_person_id_fkey(name, department_id, department:departments!people_department_id_fkey(name))')
    .eq('studio_id', who.studioId)
    .gte('work_date', input.from)
    .lte('work_date', input.to)
    .order('work_date', { ascending: false })
    .order('person_id')
    .limit(500);
  if (input.personId) query = query.eq('person_id', input.personId);
  if (input.status) query = query.eq('status', input.status);

  const { data, error } = await query;
  if (error) {
    console.error('Failed to read attendance history:', error);
    return [];
  }

  return ((data ?? []) as unknown as {
    id: string; person_id: string; work_date: string;
    check_in_at: string | null; check_out_at: string | null; status: AttendanceStatus;
    person: { name: string; department_id: string | null; department: { name: string } | null } | null;
  }[])
    .filter((row) => !input.departmentId || row.person?.department_id === input.departmentId)
    .map((row) => ({
      id: row.id,
      personId: row.person_id,
      personName: row.person?.name ?? 'Employee',
      departmentName: row.person?.department?.name ?? null,
      date: row.work_date,
      checkInAt: row.check_in_at,
      checkOutAt: row.check_out_at,
      status: row.status,
    }));
}

export type MonthlySummaryRow = {
  personId: string;
  name: string;
  employeeCode: string | null;
  departmentName: string | null;
  summary: ReturnType<typeof monthlySummary>;
};

export async function monthlySummaries(month: string): Promise<MonthlySummaryRow[]> {
  const who = await whoIsAsking();
  if (!who || !/^\d{4}-\d{2}$/.test(month)) return [];

  const from = `${month}-01`;
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const to = `${month}-${String(lastDay).padStart(2, '0')}`;

  const [{ data: peopleData }, records] = await Promise.all([
    db.from('people')
      .select(`${EMPLOYEE_SELECT}, joined_at, left_at`)
      .eq('studio_id', who.studioId)
      .not('joined_at', 'is', null)
      .lte('joined_at', `${to}T23:59:59`)
      .order('name', { ascending: true }),
    attendanceHistory({ from, to }),
  ]);

  const rows = (peopleData ?? []) as unknown as (EmployeeRow & {
    joined_at: string; left_at: string | null;
  })[];
  const today = todayIn(await orgTimezone(who.studioId));

  return rows
    .filter((p) => !p.left_at || p.left_at.slice(0, 10) >= from)
    .map((person) => ({
      personId: person.id,
      name: person.name,
      employeeCode: person.employee_code,
      departmentName: person.department?.name ?? null,
      summary: monthlySummary({
        schedule: scheduleOf(person.schedule),
        records: records.filter((r) => r.personId === person.id),
        month,
        employedFrom: person.joined_at.slice(0, 10),
        employedTo: person.left_at?.slice(0, 10) ?? null,
        today,
        suspended: Boolean(person.suspended_at),
      }),
    }));
}

/* ---- Overview aggregation ----------------------------------------------------- */

export type PeopleOverview = {
  total: number;
  active: number;
  departments: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  notCheckedInToday: number;
  todayRows: AttendanceRow[];
  departmentCounts: { id: string; name: string; count: number; status: string }[];
  recentActivity: Awaited<ReturnType<typeof teamActivity>>;
};

export async function peopleOverview(): Promise<PeopleOverview | null> {
  const who = await whoIsAsking();
  if (!who) return null;

  const [members, depts, todayRows, recent] = await Promise.all([
    team(),
    departments(),
    attendanceForDate(todayIn(await orgTimezone(who.studioId))),
    teamActivity(8),
  ]);

  return {
    total: members.length,
    active: members.filter((m) => employmentStatusOf(m) === 'active').length,
    departments: depts.filter((d) => d.status === 'active').length,
    presentToday: todayRows.filter((r) => r.status === 'present').length,
    absentToday: todayRows.filter((r) => r.status === 'absent').length,
    lateToday: todayRows.filter((r) => r.status === 'late').length,
    notCheckedInToday: todayRows.filter((r) => r.status === 'not-checked-in').length,
    todayRows,
    departmentCounts: depts.map((d) => ({ id: d.id, name: d.name, count: d.memberCount, status: d.status })),
    recentActivity: recent,
  };
}
