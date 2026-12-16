import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import {
  addToTeam, amendMember, assignDepartment, assignPosition, createDepartment,
  createPosition, departments, positions, readMember, removePosition,
} from '@/weave/team/actions';
import { whoCouldBeOnIt } from '@/weave/crew/actions';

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

it('a member holds several departments and positions at once, and joining more removes none', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Memberships test' })
    .select('id').single().throwOnError();
  studios.push(studio.id);

  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
  }).select('id').single().throwOnError();

  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Memberships test', systemRole: 'owner',
  });

  const { id: photoDept } = await createDepartment({ name: 'Photography' });
  const { id: studioDept } = await createDepartment({ name: 'Studio' });
  const { id: photographer } = await createPosition({ title: 'Photographer', departmentId: photoDept });
  const { id: editor } = await createPosition({ title: 'Editor', departmentId: photoDept });
  const { id: receptionist } = await createPosition({ title: 'Receptionist', departmentId: studioDept });

  const { id: employeeId } = await addToTeam({
    name: 'Dual Role Person', departmentIds: [photoDept], positionIds: [photographer],
  });

  let member = await readMember(employeeId);
  expect(member?.departments.map((d) => d.id)).toEqual([photoDept]);
  expect(member?.positions.map((p) => p.id)).toEqual([photographer]);

  /* Joining a second department keeps the first — and the position in it. */
  await assignDepartment({ personId: employeeId, departmentId: studioDept });
  member = await readMember(employeeId);
  expect(member?.departments.map((d) => d.id)).toEqual([photoDept, studioDept]);
  expect(member?.positions.map((p) => p.id)).toEqual([photographer]);

  /* Taking a second position keeps the first, and adds its department. */
  await assignPosition({ personId: employeeId, positionId: receptionist });
  member = await readMember(employeeId);
  expect(member?.positions.map((p) => p.id)).toEqual([photographer, receptionist]);
  expect(member?.departments.map((d) => d.id)).toEqual([photoDept, studioDept]);

  /* The crew picker carries every held position title. */
  const mate = (await whoCouldBeOnIt()).find((m) => m.personId === employeeId);
  expect(mate?.positions).toEqual(['Photographer', 'Receptionist']);

  /* A third position in the first department changes nothing else. */
  await assignPosition({ personId: employeeId, positionId: editor });
  member = await readMember(employeeId);
  expect(member?.positions.map((p) => p.id)).toEqual([photographer, receptionist, editor]);

  /* Giving one position up keeps the rest, departments included. */
  await removePosition({ personId: employeeId, positionId: editor });
  member = await readMember(employeeId);
  expect(member?.positions.map((p) => p.id)).toEqual([photographer, receptionist]);
  expect(member?.departments.map((d) => d.id)).toEqual([photoDept, studioDept]);

  /* An explicit whole-set amendment replaces memberships deliberately;
   * a held position's department always comes with it. */
  await amendMember({ personId: employeeId, departmentIds: [], positionIds: [receptionist] });
  member = await readMember(employeeId);
  expect(member?.positions.map((p) => p.id)).toEqual([receptionist]);
  expect(member?.departments.map((d) => d.id)).toEqual([studioDept]);

  /* Counts follow the junction rows. */
  expect((await departments()).find((d) => d.id === studioDept)?.memberCount).toBe(1);
  expect((await departments()).find((d) => d.id === photoDept)?.memberCount).toBe(0);
  expect((await positions()).find((p) => p.id === receptionist)?.employeeCount).toBe(1);
  expect((await positions()).find((p) => p.id === photographer)?.employeeCount).toBe(0);

  /* Another studio's department cannot be joined. */
  const { data: otherStudio } = await db.from('studios').insert({ name: 'Memberships other test' })
    .select('id').single().throwOnError();
  studios.push(otherStudio.id);
  const { data: foreign } = await db.from('departments').insert({
    studio_id: otherStudio.id, name: 'Foreign',
  }).select('id').single().throwOnError();
  await expect(assignDepartment({ personId: employeeId, departmentId: foreign.id }))
    .rejects.toThrow('Department not found.');
});
