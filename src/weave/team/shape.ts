/**
 * The people who work at a studio.
 *
 * Employment is the one relationship in this system with no edge behind it.
 * A client is a client because a booking points at them; a guest is a guest
 * because a participant row says so. Nothing derives "works here", so it is
 * recorded — as two timestamps, not a flag, because people join and leave and
 * a studio has reason to know who shot a wedding two years ago.
 *
 * THIS LIST DECIDES WHO CAN BE PUT ON A BOOKING. `weave.people` holds a
 * studio's clients and its gallery visitors in the same table, and the crew
 * picker once offered all of them, so a studio could staff a shoot with its
 * own customer. `joined_at` is the whole of the difference.
 */

export type TeamMember = {
  id: string;
  name: string;
  /** What they do here, in the studio's own words. Null until somebody says.
   *  Legacy free text: a configured position supersedes it when assigned. */
  role: string | null;
  email: string | null;
  phone: string | null;
  /** Where their picture sits in the bucket. A path, signed when looked at. */
  avatarPath: string | null;
  joinedAt: string;
  leftAt: string | null;
  /** Bookings they are on that are not behind them: dated today or later, and
   *  undated ones, because a booking nobody has put a day to is still work
   *  somebody is carrying. */
  booked: number;
  departmentId: string | null;
  departmentName: string | null;
  positionId: string | null;
  positionTitle: string | null;
  managerId: string | null;
  managerName: string | null;
  /** The studio's identifier for this employee, unique within the studio. */
  employeeCode: string | null;
  employmentType: EmploymentType | null;
  address: string | null;
  suspendedAt: string | null;
  /** What they may do in the application. Independent of position. */
  systemRole: SystemRole;
  workScheduleId: string | null;
  workScheduleName: string | null;
};

/** How somebody is engaged. The studio's words for kinds of work, not pay bands. */
export type EmploymentType = 'full-time' | 'part-time' | 'contract' | 'freelance' | 'temporary';

export const EMPLOYMENT_TYPES: { value: EmploymentType; label: string }[] = [
  { value: 'full-time', label: 'Full-time' },
  { value: 'part-time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'freelance', label: 'Freelance' },
  { value: 'temporary', label: 'Temporary' },
];

export function sayEmploymentType(type: EmploymentType | null): string {
  if (!type) return 'Full-time';
  return EMPLOYMENT_TYPES.find((t) => t.value === type)?.label ?? type;
}

/**
 * Where somebody stands in employment. DERIVED, never stored as a column:
 * left means inactive, suspended means suspended, otherwise active. The
 * timestamps are the facts; this is only their reading.
 */
export type EmploymentStatus = 'active' | 'suspended' | 'inactive';

export function employmentStatusOf(member: Pick<TeamMember, 'leftAt' | 'suspendedAt'>): EmploymentStatus {
  if (member.leftAt) return 'inactive';
  if (member.suspendedAt) return 'suspended';
  return 'active';
}

export const EMPLOYMENT_STATUSES: { value: EmploymentStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'inactive', label: 'Inactive' },
];

export function sayEmploymentStatus(status: EmploymentStatus): string {
  return EMPLOYMENT_STATUSES.find((s) => s.value === status)?.label ?? status;
}

/**
 * What somebody may do inside the application. Kept apart from position on
 * purpose: a Lead Photographer is staff here, however senior the job, and a
 * Receptionist given Manager access is a manager without the title.
 */
export type SystemRole = 'owner' | 'admin' | 'manager' | 'staff';

export const SYSTEM_ROLES: { value: SystemRole; label: string }[] = [
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Administrator' },
  { value: 'manager', label: 'Manager' },
  { value: 'staff', label: 'Staff' },
];

export function saySystemRole(role: SystemRole): string {
  return SYSTEM_ROLES.find((r) => r.value === role)?.label ?? role;
}

/** Who may run the People module itself: departments, positions, employees. */
export function canManagePeople(role: SystemRole): boolean {
  return role === 'owner' || role === 'admin';
}

/** Who may record and correct attendance: people management, plus managers. */
export function canRecordAttendance(role: SystemRole): boolean {
  return canManagePeople(role) || role === 'manager';
}

export type OrgStatus = 'active' | 'inactive';

export type Department = {
  id: string;
  name: string;
  description: string | null;
  headPersonId: string | null;
  headName: string | null;
  status: OrgStatus;
  memberCount: number;
};

export type Position = {
  id: string;
  departmentId: string;
  departmentName: string | null;
  title: string;
  description: string | null;
  status: OrgStatus;
  employeeCount: number;
};

export function worksHere(member: TeamMember): boolean {
  return member.leftAt === null;
}

/**
 * Said as the studio, not as a row count.
 *
 * A studio of one is the common case and should not read as a deficiency.
 */
export function sayTeam(members: TeamMember[]): string {
  const here = members.filter(worksHere);
  const gone = members.length - here.length;

  if (here.length === 0) return 'No team members.';
  const current = `${here.length} ${here.length === 1 ? 'member' : 'members'}`;
  if (gone === 0) return `${current}.`;
  return `${current}, ${gone} former.`;
}

/**
 * What somebody is carrying, said on their line.
 *
 * The absence is stated. A team list that cannot say who is busy is an
 * address book, and a blank where a count belongs reads as a broken row.
 */
export function sayLoad(member: TeamMember): string {
  if (member.booked === 0) return 'No bookings';
  return `On ${member.booked} ${member.booked === 1 ? 'booking' : 'bookings'}`;
}

/**
 * What they have already done, said only when there is some.
 *
 * Capped nowhere here, but the page shows the recent ones: a list of every
 * shoot somebody has ever been on stops being a reading and becomes an
 * archive, and nobody scrolls an archive.
 */
export function sayDone(n: number): string | null {
  if (n === 0) return null;
  return `${n} earlier ${n === 1 ? 'booking' : 'bookings'}`;
}

/**
 * How long somebody has been here, said as a duration.
 *
 * Under a month there is no duration worth rounding, so this says nothing and
 * the joined date beside it carries the fact on its own.
 */
export function sayTenure(member: TeamMember, today: string): string | null {
  if (!worksHere(member)) return null;
  const joined = member.joinedAt.slice(0, 10);
  const start = new Date(`${joined}T00:00:00Z`);
  const now = new Date(`${today}T00:00:00Z`);
  let months = (now.getUTCFullYear() - start.getUTCFullYear()) * 12
    + (now.getUTCMonth() - start.getUTCMonth());
  if (now.getUTCDate() < start.getUTCDate()) months -= 1;
  if (months < 1) return null;
  if (months < 12) return `${months} ${months === 1 ? 'month' : 'months'} here`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? 'year' : 'years'} here`;
}

/** The next dated booking ahead, or null when every booking ahead is undated. */
export function nextShootOn(work: { on: string | null }[], today: string): string | null {
  const dated = work
    .map((w) => w.on)
    .filter((on): on is string => on !== null && on >= today)
    .sort();
  return dated[0] ?? null;
}

/**
 * Work grouped by day, in the order it arrives: the date stated once per day
 * in the heading, rows below carrying only their time. Undated work is one
 * group of its own at the end, as on the bookings register.
 */
export function groupWorkByDay<T extends { on: string | null }>(work: T[]): { on: string | null; items: T[] }[] {
  const groups = new Map<string, { on: string | null; items: T[] }>();
  for (const item of work) {
    const key = item.on ?? 'none';
    let group = groups.get(key);
    if (!group) {
      group = { on: item.on, items: [] };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}

/**
 * What stands in the way of letting somebody go.
 *
 * Not a block — a studio knows its own business, and somebody can leave with
 * shoots still on the books. But nobody should discover it afterwards.
 */
export function sayLeaving(member: TeamMember): string | null {
  if (member.booked === 0) return null;
  const n = member.booked;
  return `${member.name} is on ${n} unfinished ${n === 1 ? 'booking' : 'bookings'}.`;
}

/* ---- Work schedules and attendance --------------------------------------- */

export type WorkSchedule = {
  id: string;
  name: string;
  /** ISO weekdays: 1 = Monday .. 7 = Sunday. */
  days: number[];
  /** Local clock times, "HH:MM". */
  startTime: string;
  endTime: string;
  graceMinutes: number;
  status: OrgStatus;
};

export type AttendanceStatus = 'present' | 'late' | 'half-day' | 'on-leave' | 'absent';

/** A recorded day, as attendance reads it. Derived standings are added at read time. */
export type AttendanceRecord = {
  id: string;
  personId: string;
  date: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: AttendanceStatus;
};

/** Every standing a register row can show, recorded or derived. */
export type DayStanding =
  | AttendanceStatus
  | 'not-checked-in'
  | 'off'
  | 'suspended';

export const DAY_STANDINGS: { value: DayStanding; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'late', label: 'Late' },
  { value: 'absent', label: 'Absent' },
  { value: 'half-day', label: 'Half-day' },
  { value: 'on-leave', label: 'On leave' },
  { value: 'not-checked-in', label: 'Not checked in' },
  { value: 'off', label: 'Off' },
  { value: 'suspended', label: 'Suspended' },
];

export function sayDayStanding(standing: DayStanding): string {
  return DAY_STANDINGS.find((s) => s.value === standing)?.label ?? standing;
}

/** ISO weekday of a YYYY-MM-DD day: Monday 1 .. Sunday 7. */
export function weekdayOf(date: string): number {
  return ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export function minutesOf(clock: string): number {
  const [h, m] = clock.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function isWorkingDay(schedule: WorkSchedule | null, date: string): boolean {
  return schedule !== null && schedule.days.includes(weekdayOf(date));
}

/**
 * What a day stands as, derived the same way everywhere it is read.
 *
 * A recording wins (its present/late was derived when it was written, from
 * the schedule then in force). Otherwise: a non-working day is off, never
 * absent; a working day in the past is absent; today becomes absent only
 * once the start plus grace has passed — before that the honest reading is
 * not checked in yet, not absent. Suspension outranks derivation: a
 * suspended employee is not expected, recorded or not, unless a record
 * somehow exists, in which case the record stands.
 */
export function deriveDayStanding(input: {
  schedule: WorkSchedule | null;
  date: string;
  today: string;
  nowMinutes: number;
  recordStatus: AttendanceStatus | null;
  suspended: boolean;
}): DayStanding {
  if (input.recordStatus) return input.recordStatus;
  if (input.suspended) return 'suspended';
  if (!isWorkingDay(input.schedule, input.date)) return 'off';
  if (input.date < input.today) return 'absent';
  if (input.date === input.today && input.schedule) {
    return input.nowMinutes > minutesOf(input.schedule.startTime) + input.schedule.graceMinutes
      ? 'absent'
      : 'not-checked-in';
  }
  return 'not-checked-in';
}

export type MonthlySummary = {
  present: number;
  late: number;
  absent: number;
  halfDay: number;
  onLeave: number;
  /** Working days elapsed in the month, inside the employment window. */
  recordedWorkingDays: number;
};

/**
 * One employee's month, counted over working days only.
 *
 * Non-working days never count as absence. Days after today do not count
 * at all — a summary of a month still running is a summary so far. Records
 * are matched by date; a working day with no record and no derivation yet
 * (today, before grace expires) is simply not counted yet.
 */
export function monthlySummary(input: {
  schedule: WorkSchedule | null;
  records: { date: string; status: AttendanceStatus }[];
  month: string;
  employedFrom: string;
  employedTo: string | null;
  today: string;
  suspended: boolean;
}): MonthlySummary {
  const summary: MonthlySummary = {
    present: 0, late: 0, absent: 0, halfDay: 0, onLeave: 0, recordedWorkingDays: 0,
  };
  if (!input.schedule) return summary;

  const byDate = new Map(input.records.map((r) => [r.date, r.status]));
  const [year, month] = input.month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${input.month}-${String(day).padStart(2, '0')}`;
    if (date < input.employedFrom) continue;
    if (input.employedTo && date > input.employedTo) continue;
    if (date > input.today) continue;
    if (!isWorkingDay(input.schedule, date)) continue;
    summary.recordedWorkingDays += 1;
    const standing = deriveDayStanding({
      schedule: input.schedule,
      date,
      today: input.today,
      nowMinutes: 0,
      recordStatus: byDate.get(date) ?? null,
      suspended: input.suspended,
    });
    if (standing === 'present') summary.present += 1;
    else if (standing === 'late') summary.late += 1;
    else if (standing === 'absent') summary.absent += 1;
    else if (standing === 'half-day') summary.halfDay += 1;
    else if (standing === 'on-leave') summary.onLeave += 1;
  }
  return summary;
}
