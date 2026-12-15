import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { addToTeam, amendMember, readMember } from '@/weave/team/actions';
import { attendanceForDate } from '@/weave/team/attendance';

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

it('each member carries their own working week, entered on their own form', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Member schedule test' })
    .select('id').single().throwOnError();
  studios.push(studio.id);
  /* This studio opens Mon–Sat; its members' ticks intersect with that. */
  await db.from('studios').update({
    opening_hours: [1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '08:00', close: '17:00' })),
  }).eq('id', studio.id).throwOnError();

  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
  }).select('id').single().throwOnError();

  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Member schedule test', systemRole: 'owner',
  });

  /* Ada works Mon–Fri. The ticks on her form become her schedule. */
  const { id: adaId } = await addToTeam({
    name: 'Adaeze Okafor', joinedOn: '2026-01-01',
    workingDays: [1, 2, 3, 4, 5],
  });
  const ada = (await readMember(adaId))!;
  expect(ada.workingDays).toEqual([1, 2, 3, 4, 5]);
  expect(ada.schedulePattern).toBe('Mon–Fri 08:00–17:00');

  /* Blessing works the same week, recorded on her own row. */
  const { id: blessingId } = await addToTeam({
    name: 'Blessing Nwosu', joinedOn: '2026-01-01',
    workingDays: [5, 1, 2, 3, 4],
  });
  expect((await readMember(blessingId))?.workingDays).toEqual([1, 2, 3, 4, 5]);

  /* Chidi works Tue–Sat, different hours: his own schedule, his own pattern. */
  const { id: chidiId } = await addToTeam({
    name: 'Chidi Eze', joinedOn: '2026-01-01',
    workingDays: [2, 3, 4, 5, 6],
  });
  const chidi = (await readMember(chidiId))!;
  expect(chidi.workingDays).toEqual([2, 3, 4, 5, 6]);
  expect(chidi.schedulePattern).toBe('Tue–Sat 08:00–17:00');

  /* Sunday 2026-12-06: Chidi is off by his own roster — never absent for it. */
  const sunday = await attendanceForDate('2026-12-06');
  expect(sunday.find((r) => r.personId === chidiId)?.status).toBe('off');
  expect(sunday.find((r) => r.personId === adaId)?.status).toBe('off');

  /* Ada's week changes on her own form: Saturdays join it. */
  await amendMember({
    personId: adaId,
    workingDays: [1, 2, 3, 4, 5, 6],
  });
  const adaAfter = (await readMember(adaId))!;
  expect(adaAfter.schedulePattern).toBe('Mon–Sat 08:00–17:00');
  const saturday = await attendanceForDate('2026-12-05');
  expect(saturday.find((r) => r.personId === adaId)?.status).not.toBe('off');

  /* Unticking every day clears the schedule — honestly "no schedule", not off. */
  await amendMember({ personId: adaId, workingDays: [] });
  const cleared = (await readMember(adaId))!;
  expect(cleared.workingDays).toBeNull();
  expect(cleared.schedulePattern).toBeNull();
  const afterClear = await attendanceForDate('2026-12-07');
  expect(afterClear.find((r) => r.personId === adaId)?.status).toBe('no-schedule');

  /* Invalid weeks refuse rather than saving nonsense. */
  await expect(addToTeam({ name: 'Bad Days', workingDays: [8] })).rejects.toThrow('valid working days');

  /* The hours are the studio's: opening time set in Business Configuration
   * is the expected start for every member's working days, live. */
  await db.from('studios').update({
    opening_hours: [1, 2, 3, 4, 5].map((day) => ({ day, open: '09:00', close: '18:00' })),
  }).eq('id', studio.id).throwOnError();
  const blessingDay = await attendanceForDate('2026-12-07');
  expect(blessingDay.find((r) => r.personId === blessingId)?.scheduledStart).toBe('09:00');
  expect((await readMember(blessingId))?.schedulePattern).toBe('Mon–Fri 09:00–18:00');
});
