import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import {
  addToTeam, amendMember, createDepartment, createPosition, departments,
  positions, readMember, setDepartmentStatus, setEmploymentStatus, team,
} from '@/weave/team/actions';
import {
  attendanceForDate, attendanceHistory, createWorkSchedule, recordManual,
} from '@/weave/team/attendance';

vi.hoisted(async () => {
  if (!globalThis.WebSocket) {
    const { default: WebSocket } = await import('ws');
    vi.stubGlobal('WebSocket', WebSocket);
  }
});
vi.mock('@/weave/studio', () => ({ whoIsAsking: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const studios: string[] = [];

afterAll(async () => {
  vi.unstubAllGlobals();
  if (studios.length === 0) return;
  const { data } = await db.from('studios').delete().in('id', studios).select('id').throwOnError();
  expect(data).toHaveLength(studios.length);
});

it('organises employees into departments and positions, and records attendance with corrections kept', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'People org test' })
    .select('id').single().throwOnError();
  studios.push(studio.id);

  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
  }).select('id').single().throwOnError();

  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'People org test', systemRole: 'owner',
  });

  const { id: departmentId } = await createDepartment({
    name: 'Photography', description: 'Shoots', headPersonId: actor.id,
  });
  await expect(createDepartment({ name: 'photography' })).rejects.toThrow('already exists');

  const { id: positionId } = await createPosition({
    title: 'Photographer', departmentId, description: 'Shoots weddings',
  });

  const { id: employeeId } = await addToTeam({
    name: 'Adaeze Okafor', email: 'ada@example.com', phone: '0801',
    departmentId, positionId, employmentType: 'full-time', joinedOn: '2026-02-01',
  });

  const employee = await readMember(employeeId);
  expect(employee).toMatchObject({
    employeeCode: 'EMP-002', departmentName: 'Photography',
    positionTitle: 'Photographer', employmentType: 'full-time', systemRole: 'staff',
  });

  await expect(amendMember({ personId: employeeId, managerId: employeeId }))
    .rejects.toThrow('cannot report to themselves');

  await expect(setDepartmentStatus({ id: departmentId, status: 'inactive' }))
    .rejects.toThrow('still assigned');

  const schedule = await createWorkSchedule({
    name: 'Studio hours', days: [1, 2, 3, 4, 5], startTime: '08:00', endTime: '17:00', graceMinutes: 15,
  });
  await amendMember({ personId: employeeId, workScheduleId: schedule.id });

  // A manual recording for a past Monday, late against the schedule grace.
  await recordManual({
    personId: employeeId, date: '2026-12-07',
    checkIn: '08:20', checkOut: '17:00',
  });

  const monday = await attendanceForDate('2026-12-07');
  expect(monday.find((r) => r.personId === employeeId)).toMatchObject({
    status: 'late', scheduledStart: '08:00', departmentName: 'Photography',
  });

  // Changing a recorded day without a reason is refused; with one, the
  // previous values survive in the corrections audit.
  await expect(recordManual({
    personId: employeeId, date: '2026-12-07', checkIn: '08:05',
  })).rejects.toThrow('reason is required');
  await recordManual({
    personId: employeeId, date: '2026-12-07', checkIn: '08:05', reason: 'Traffic on the expressway',
  });

  const { data: corrections } = await db.from('attendance_corrections')
    .select('previous, next, reason')
    .eq('studio_id', studio.id)
    .eq('person_id', employeeId)
    .throwOnError();
  expect(corrections).toHaveLength(1);
  expect(corrections[0].reason).toBe('Traffic on the expressway');
  expect((corrections[0].previous as { status: string }).status).toBe('late');

  const history = await attendanceHistory({ personId: employeeId, from: '2026-12-01', to: '2026-12-31' });
  expect(history).toMatchObject([{ date: '2026-12-07', status: 'present' }]);

  // Suspension removes the derived expectation but keeps the record.
  await setEmploymentStatus({ personId: employeeId, status: 'suspended' });
  const suspended = await readMember(employeeId);
  expect(suspended?.suspendedAt).toBeTruthy();

  const depts = await departments();
  expect(depts.find((d) => d.id === departmentId)).toMatchObject({ memberCount: 1, headName: 'Studio Owner' });
  const pos = await positions();
  expect(pos.find((p) => p.id === positionId)).toMatchObject({ employeeCount: 1, departmentName: 'Photography' });
  expect((await team()).map((m) => m.id)).toContain(employeeId);
});
