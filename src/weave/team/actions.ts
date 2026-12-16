'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { occasionRowsFor } from '@/weave/bookings/actions';
import { occasionWords, type BookingStage } from '@/weave/bookings/shape';
import {
  canManagePeople, EMPLOYMENT_TYPES, saySchedule, SYSTEM_ROLES, workingWeek,
  type Department, type EmploymentType, type Position, type StudioDayHours, type SystemRole, type TeamMember,
} from './shape';

const MEMBER_SELECT =
  'id, name, email, phone, avatar_path, joined_at, left_at, '
  + 'manager_id, employee_code, employment_type, address, '
  + 'suspended_at, system_role, working_days, '
  + 'manager:people!manager_id(name), '
  + 'crew:crew(booking:bookings(scheduled_for))';

type MemberRow = {
  id: string; name: string; email: string | null; phone: string | null;
  avatar_path: string | null;
  joined_at: string; left_at: string | null;
  manager_id: string | null;
  employee_code: string | null; employment_type: EmploymentType | null; address: string | null;
  suspended_at: string | null; system_role: SystemRole;
  working_days: number[] | null;
  manager: { name: string } | null;
  crew: { booking: { scheduled_for: string | null } | null }[];
};

/**
 * Department and position memberships by person, in the order they were
 * joined. Memberships are rows of their own (`people_departments`,
 * `people_positions`) — a member can belong to several of each at once.
 */
export async function membershipsOf(
  studioId: string, personIds?: string[],
): Promise<{
  departmentsByPerson: Map<string, TeamMember['departments']>;
  positionsByPerson: Map<string, TeamMember['positions']>;
}> {
  const departmentsByPerson = new Map<string, TeamMember['departments']>();
  const positionsByPerson = new Map<string, TeamMember['positions']>();
  if (personIds && personIds.length === 0) return { departmentsByPerson, positionsByPerson };

  let deptQuery = db.from('people_departments')
    .select('person_id, department_id, department:departments(name)')
    .eq('studio_id', studioId)
    .order('created_at', { ascending: true });
  if (personIds) deptQuery = deptQuery.in('person_id', personIds);
  let posQuery = db.from('people_positions')
    .select('person_id, position_id, position:positions(title, department_id)')
    .eq('studio_id', studioId)
    .order('created_at', { ascending: true });
  if (personIds) posQuery = posQuery.in('person_id', personIds);

  const [{ data: deptData, error: deptError }, { data: posData, error: posError }] = await Promise.all([deptQuery, posQuery]);
  if (deptError) console.error('Failed to read department memberships:', deptError);
  if (posError) console.error('Failed to read position memberships:', posError);

  for (const row of (deptData ?? []) as unknown as {
    person_id: string; department_id: string; department: { name: string } | null;
  }[]) {
    const list = departmentsByPerson.get(row.person_id) ?? [];
    list.push({ id: row.department_id, name: row.department?.name ?? null });
    departmentsByPerson.set(row.person_id, list);
  }
  for (const row of (posData ?? []) as unknown as {
    person_id: string; position_id: string;
    position: { title: string | null; department_id: string } | null;
  }[]) {
    const list = positionsByPerson.get(row.person_id) ?? [];
    list.push({
      id: row.position_id,
      title: row.position?.title ?? null,
      departmentId: row.position?.department_id ?? '',
    });
    positionsByPerson.set(row.person_id, list);
  }
  return { departmentsByPerson, positionsByPerson };
}

async function currentMembershipIds(studioId: string, personId: string) {
  const { departmentsByPerson, positionsByPerson } = await membershipsOf(studioId, [personId]);
  return {
    departmentIds: (departmentsByPerson.get(personId) ?? []).map((d) => d.id),
    positionIds: (positionsByPerson.get(personId) ?? []).map((p) => p.id),
  };
}

/** The studio's opening hours by weekday — the hours every member's working week runs on. */
export async function orgDayHours(studioId: string): Promise<StudioDayHours[]> {
  const { data } = await db.from('studios')
    .select('opening_hours')
    .eq('id', studioId).maybeSingle();
  const raw = (data as { opening_hours: unknown } | null)?.opening_hours;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const e = entry as Partial<StudioDayHours> | null;
    const day = e?.day;
    const open = e?.open;
    const close = e?.close;
    return day !== undefined && Number.isInteger(day) && day >= 1 && day <= 7 && open && close
      ? [{ day, open: String(open), close: String(close) }]
      : [];
  });
}

function memberOf(
  row: MemberRow,
  today: string,
  studioHours: StudioDayHours[],
  departments: TeamMember['departments'] = [],
  positions: TeamMember['positions'] = [],
): TeamMember {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    avatarPath: row.avatar_path,
    joinedAt: row.joined_at,
    leftAt: row.left_at,
    /*
     * NOT BEHIND THEM: dated today or later, and undated ones too. A booking
     * nobody has put a day to is still work somebody is carrying, and this
     * count has to mean exactly what the list on their page shows — a heading
     * that disagrees with the rows under it is worse than no heading.
     */
    booked: (row.crew ?? []).filter(
      (c) => !c.booking?.scheduled_for || c.booking.scheduled_for >= today,
    ).length,
    departments,
    positions,
    managerId: row.manager_id,
    managerName: row.manager?.name ?? null,
    employeeCode: row.employee_code,
    employmentType: row.employment_type,
    address: row.address,
    suspendedAt: row.suspended_at,
    systemRole: row.system_role,
    workingDays: row.working_days,
    schedulePattern: saySchedule(workingWeek(row.working_days, studioHours)),
  };
}

export type MemberScheduleInput = {
  /** ISO weekdays 1 (Mon) .. 7 (Sun) this member works. Empty clears the week. Hours come from the studio. */
  workingDays?: number[];
};

/**
 * A member's own working week, entered on the member form and stored on
 * their row. The hours of that week are the studio's opening and closing
 * hours (Business Configuration), read live wherever attendance derives –
 * one place to change them, effective for everyone at once. Unticked days
 * are days off; an empty tick list is an explicit "no week recorded".
 */
async function memberWeekPatch(input: MemberScheduleInput): Promise<
  { provided: false } | { provided: true; fields: { working_days: number[] | null } }
> {
  if (input.workingDays === undefined) return { provided: false };
  const days = [...new Set(input.workingDays)].sort((a, b) => a - b);
  if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    throw new Error('Select valid working days.');
  }
  return { provided: true, fields: { working_days: days.length > 0 ? days : null } };
}

/** People management is owner/administrator work, enforced here, not by hiding buttons. */
function requirePeopleManager(role: string): void {
  if (!canManagePeople(role as SystemRole)) throw new Error('Not permitted');
}

async function belongsToStudio(table: 'departments' | 'positions', studioId: string, id: string) {
  const { data } = await db.from(table).select('id, status').eq('id', id).eq('studio_id', studioId).maybeSingle();
  return (data ?? null) as { id: string; status: string } | null;
}

async function employeeOf(studioId: string, personId: string) {
  const { data } = await db.from('people')
    .select('id, name, joined_at, left_at, suspended_at')
    .eq('id', personId).eq('studio_id', studioId)
    .not('joined_at', 'is', null)
    .maybeSingle();
  return (data ?? null) as {
    id: string; name: string; joined_at: string; left_at: string | null; suspended_at: string | null;
  } | null;
}

/**
 * Validate a department/position/manager assignment against the studio's own
 * records. A member can hold several departments and several positions; the
 * departments returned are the chosen ones plus every held position's own
 * department — holding a position in a department means belonging to it, so
 * the two memberships can never disagree about that.
 */
async function validateAssignment(
  studioId: string,
  input: { departmentIds?: readonly string[] | null; positionIds?: readonly string[] | null; managerId?: string | null },
  selfId?: string,
): Promise<{ departmentIds: string[]; positionIds: string[]; managerId: string | null }> {
  const departmentIds = [...new Set((input.departmentIds ?? []).filter(Boolean))];
  const positionIds = [...new Set((input.positionIds ?? []).filter(Boolean))];
  const managerId = input.managerId ?? null;

  if (managerId) {
    if (selfId && managerId === selfId) throw new Error('Somebody cannot report to themselves.');
    const manager = await employeeOf(studioId, managerId);
    if (!manager) throw new Error('Reporting manager not found.');
  }

  const departmentOfPosition = new Map<string, string>();
  if (positionIds.length > 0) {
    const { data } = await db.from('positions')
      .select('id, department_id, status')
      .eq('studio_id', studioId)
      .in('id', positionIds);
    const found = new Map(
      ((data ?? []) as { id: string; department_id: string; status: string }[])
        .map((p) => [p.id, p]),
    );
    for (const positionId of positionIds) {
      const position = found.get(positionId);
      if (!position) throw new Error('Position not found.');
      if (position.status !== 'active') throw new Error('That position is inactive.');
      departmentOfPosition.set(positionId, position.department_id);
    }
  }

  if (departmentIds.length > 0) {
    const { data } = await db.from('departments')
      .select('id, status')
      .eq('studio_id', studioId)
      .in('id', departmentIds);
    const found = new Map(
      ((data ?? []) as { id: string; status: string }[]).map((d) => [d.id, d]),
    );
    for (const departmentId of departmentIds) {
      const department = found.get(departmentId);
      if (!department) throw new Error('Department not found.');
      if (department.status !== 'active') throw new Error('That department is inactive.');
    }
  }

  const finalDepartments = [...departmentIds];
  for (const positionId of positionIds) {
    const departmentId = departmentOfPosition.get(positionId);
    if (departmentId && !finalDepartments.includes(departmentId)) finalDepartments.push(departmentId);
  }

  return { departmentIds: finalDepartments, positionIds, managerId };
}

/** Write a member's whole department and position memberships, as validated. */
async function writeAssignment(
  studioId: string, personId: string, departmentIds: string[], positionIds: string[],
): Promise<void> {
  const { error: clearedDepartments } = await db.from('people_departments')
    .delete().eq('studio_id', studioId).eq('person_id', personId);
  if (clearedDepartments) {
    console.error('Failed to clear department memberships:', clearedDepartments);
    throw new Error('Could not save that');
  }
  if (departmentIds.length > 0) {
    const { error } = await db.from('people_departments').insert(
      departmentIds.map((departmentId) => ({ studio_id: studioId, person_id: personId, department_id: departmentId })),
    );
    if (error) {
      console.error('Failed to write department memberships:', error);
      throw new Error('Could not save that');
    }
  }

  const { error: clearedPositions } = await db.from('people_positions')
    .delete().eq('studio_id', studioId).eq('person_id', personId);
  if (clearedPositions) {
    console.error('Failed to clear position memberships:', clearedPositions);
    throw new Error('Could not save that');
  }
  if (positionIds.length > 0) {
    const { error } = await db.from('people_positions').insert(
      positionIds.map((positionId) => ({ studio_id: studioId, person_id: personId, position_id: positionId })),
    );
    if (error) {
      console.error('Failed to write position memberships:', error);
      throw new Error('Could not save that');
    }
  }
}

async function nextEmployeeCode(studioId: string): Promise<string> {
  const { count } = await db.from('people')
    .select('id', { count: 'exact', head: true })
    .eq('studio_id', studioId)
    .not('joined_at', 'is', null);
  let seq = (count ?? 0) + 1;
  for (;;) {
    const code = `EMP-${String(seq).padStart(3, '0')}`;
    const { data } = await db.from('people')
      .select('id').eq('studio_id', studioId).eq('employee_code', code)
      .maybeSingle();
    if (!data) return code;
    seq += 1;
  }
}

function validEmploymentType(value: string | null | undefined): EmploymentType | null {
  if (value === undefined || value === null || value === '') return null;
  if (!EMPLOYMENT_TYPES.some((t) => t.value === value)) throw new Error('Select an employment type.');
  return value as EmploymentType;
}

function validSystemRole(value: string | null | undefined): SystemRole | null {
  if (value === undefined || value === null || value === '') return null;
  if (!SYSTEM_ROLES.some((r) => r.value === value)) throw new Error('Select a system role.');
  return value as SystemRole;
}

/**
 * Who works here.
 *
 * `weave.people` holds everybody a studio knows, so this is the reading that
 * separates the ones it employs from the ones it serves. Everything that asks
 * "who could do this work" has to come through here — the alternative is the
 * crew picker offering a studio its own customers, which is what it did.
 */

export async function team(): Promise<TeamMember[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const today = new Date().toLocaleDateString('en-CA');

  const [{ data, error }, memberships] = await Promise.all([
    db.from('people')
      .select(MEMBER_SELECT)
      .eq('studio_id', who.studioId)
      .not('joined_at', 'is', null)
      .order('left_at', { ascending: true, nullsFirst: true })
      .order('joined_at', { ascending: true }),
    membershipsOf(who.studioId),
  ]);

  if (error) {
    console.error('Failed to read the team:', error);
    return [];
  }

  const studioHours = await orgDayHours(who.studioId);
  return ((data ?? []) as unknown as MemberRow[]).map((row) => memberOf(
    row, today, studioHours,
    memberships.departmentsByPerson.get(row.id) ?? [],
    memberships.positionsByPerson.get(row.id) ?? [],
  ));
}

/**
 * Somebody starts working here.
 *
 * It always makes a new person rather than matching a name against the ones
 * already known. A studio may well employ somebody who was once a client, but
 * deciding that the Chidi on the team is the Chidi in the client list is the
 * kind of helpfulness that quietly merges two different people.
 */
export async function addToTeam(input: {
  name: string; email?: string; phone?: string; address?: string | null;
  departmentIds?: string[]; positionIds?: string[]; managerId?: string | null;
  employmentType?: EmploymentType | null;
  /** YYYY-MM-DD. Defaults to today. */
  joinedOn?: string | null;
  /** Only an owner may assign system access above staff. */
  systemRole?: SystemRole | null;
} & MemberScheduleInput): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('Who is joining?');

  const systemRole = validSystemRole(input.systemRole);
  if (systemRole && systemRole !== 'staff' && who.systemRole !== 'owner') {
    throw new Error('Only the owner can assign system access.');
  }

  const assignment = await validateAssignment(who.studioId, input);
  const employmentType = validEmploymentType(input.employmentType);

  const week = await memberWeekPatch(input);
  const weekFields = week.provided ? week.fields : { working_days: null };

  let joinedAt = new Date().toISOString();
  if (input.joinedOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.joinedOn)) throw new Error('Enter a valid joined date.');
    joinedAt = `${input.joinedOn}T00:00:00.000Z`;
  }

  const employeeCode = await nextEmployeeCode(who.studioId);

  const { data, error } = await db.from('people').insert({
    studio_id: who.studioId,
    name,
    email: input.email?.trim().toLowerCase() || null,
    phone: input.phone?.trim() || null,
    address: input.address?.trim() || null,
    manager_id: assignment.managerId,
    employee_code: employeeCode,
    employment_type: employmentType,
    ...weekFields,
    system_role: systemRole ?? 'staff',
    joined_at: joinedAt,
  }).select('id').single();

  if (error || !data) {
    console.error('Could not add them to the team:', error);
    throw new Error('Could not add them');
  }

  try {
    await writeAssignment(who.studioId, data.id, assignment.departmentIds, assignment.positionIds);
  } catch (failure) {
    /* A member with no memberships written is not half-added: take the row back. */
    await db.from('people').delete().eq('id', data.id).eq('studio_id', who.studioId);
    throw failure;
  }

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: data.id,
    action: 'joined', actor_id: who.personId,
    payload: {
      name, employee_code: employeeCode,
      department_ids: assignment.departmentIds, position_ids: assignment.positionIds,
    },
  });

  revalidatePath('/team');
  return { id: data.id };
}

/**
 * Somebody stops working here.
 *
 * Their row stays, and so does every booking they were on. A studio that
 * cannot say who photographed a wedding because the photographer left has
 * lost something it needed, and the crew rows are the only record of it.
 */
export async function theyLeft(input: { personId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  if (input.personId === who.personId) {
    throw new Error('You cannot take yourself off the team');
  }

  const { error } = await db.from('people')
    .update({ left_at: new Date().toISOString() })
    .eq('id', input.personId).eq('studio_id', who.studioId)
    .not('joined_at', 'is', null);
  if (error) throw new Error('Could not do that');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action: 'left', actor_id: who.personId, payload: {},
  });

  revalidatePath('/team');
}

/** They came back. People do. */
export async function theyReturned(input: { personId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const { error } = await db.from('people')
    .update({ left_at: null })
    .eq('id', input.personId).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action: 'rejoined', actor_id: who.personId, payload: {},
  });

  revalidatePath('/team');
}

/**
 * Change what the studio holds about somebody who works here.
 *
 * THE ROLE IS CHANGED HERE AND NOWHERE ELSE. Putting somebody on a booking
 * fills a blank role, because that is the moment a studio first needs the
 * word — but it will not overwrite one, and the crew panel says so. This is
 * where it is changed deliberately, which is what that promise means.
 *
 * Every field may be emptied again. A phone number that turns out to be wrong
 * is worse than no phone number.
 */
export async function amendMember(input: {
  personId: string;
  name?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  /**
   * The member's whole department and position memberships. Provided means
   * "these, exactly" — an empty list clears them. Omitted leaves the
   * recorded memberships standing, so a manager-only change never disturbs them.
   */
  departmentIds?: string[];
  positionIds?: string[];
  managerId?: string | null;
  employmentType?: EmploymentType | null;
  joinedOn?: string | null;
  systemRole?: SystemRole | null;
} & MemberScheduleInput): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    /* A person with no name is a row nobody can find again. */
    if (!name) throw new Error('A team member needs a name');
    patch.name = name;
  }
  if (input.email !== undefined) patch.email = input.email?.trim().toLowerCase() || null;
  if (input.phone !== undefined) patch.phone = input.phone?.trim() || null;
  if (input.address !== undefined) patch.address = input.address?.trim() || null;
  if (input.employmentType !== undefined) patch.employment_type = validEmploymentType(input.employmentType);

  if (input.systemRole !== undefined) {
    if (who.systemRole !== 'owner') throw new Error('Only the owner can assign system access.');
    patch.system_role = validSystemRole(input.systemRole);
  }

  const week = await memberWeekPatch(input);
  if (week.provided) Object.assign(patch, week.fields);

  if (input.joinedOn !== undefined && input.joinedOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.joinedOn)) throw new Error('Enter a valid joined date.');
    patch.joined_at = `${input.joinedOn}T00:00:00.000Z`;
  }

  /*
   * Memberships are validated as a whole set. A provided list replaces the
   * recorded one; whichever list was not provided stands as recorded, and
   * every held position's department joins the department set.
   */
  const membershipsProvided = input.departmentIds !== undefined || input.positionIds !== undefined;
  let resolvedMemberships: { departmentIds: string[]; positionIds: string[] } | undefined;
  if (membershipsProvided || input.managerId !== undefined) {
    let departmentIds = input.departmentIds;
    let positionIds = input.positionIds;
    if (membershipsProvided) {
      const employee = await employeeOf(who.studioId, input.personId);
      if (!employee) throw new Error('Team member not found.');
      if (departmentIds === undefined || positionIds === undefined) {
        const current = await currentMembershipIds(who.studioId, input.personId);
        departmentIds ??= current.departmentIds;
        positionIds ??= current.positionIds;
      }
    }

    const assignment = await validateAssignment(
      who.studioId,
      { departmentIds: departmentIds ?? [], positionIds: positionIds ?? [], managerId: input.managerId },
      input.personId,
    );
    if (input.managerId !== undefined) patch.manager_id = assignment.managerId;
    if (membershipsProvided) {
      resolvedMemberships = {
        departmentIds: assignment.departmentIds,
        positionIds: assignment.positionIds,
      };
    }
  }

  if (Object.keys(patch).length === 0 && !resolvedMemberships) return;

  if (typeof patch.email === 'string' && patch.email && !patch.email.includes('@')) {
    throw new Error('That is not an email address');
  }

  /*
   * Scoped to somebody who WORKS here. `weave.people` holds a studio's
   * clients in the same table, and this endpoint must not become a way to
   * edit one of them from the team page.
   */
  if (Object.keys(patch).length > 0) {
    const { error } = await db.from('people')
      .update(patch)
      .eq('id', input.personId).eq('studio_id', who.studioId)
      .not('joined_at', 'is', null);

    if (error) {
      console.error('Could not change that team member:', error);
      throw new Error('Could not save that');
    }
  }

  if (resolvedMemberships) {
    await writeAssignment(
      who.studioId, input.personId,
      resolvedMemberships.departmentIds, resolvedMemberships.positionIds,
    );
  }

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action: 'amended', actor_id: who.personId,
    payload: {
      ...patch,
      ...(resolvedMemberships
        ? { department_ids: resolvedMemberships.departmentIds, position_ids: resolvedMemberships.positionIds }
        : {}),
    },
  });

  revalidatePath('/team');
  revalidatePath(`/team/${input.personId}`);
  revalidatePath('/bookings');
}

/**
 * Add a department to a member's memberships, keeping every department and
 * position already recorded. Joining is additive: it never moves somebody
 * out of anywhere, which is what department assignment used to do.
 */
export async function assignDepartment(input: { personId: string; departmentId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);
  if (!(await employeeOf(who.studioId, input.personId))) throw new Error('Team member not found.');

  const current = await currentMembershipIds(who.studioId, input.personId);
  const assignment = await validateAssignment(
    who.studioId,
    { departmentIds: [...current.departmentIds, input.departmentId], positionIds: current.positionIds },
    input.personId,
  );
  await writeAssignment(who.studioId, input.personId, assignment.departmentIds, assignment.positionIds);

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action: 'amended', actor_id: who.personId,
    payload: { department_ids: assignment.departmentIds, position_ids: assignment.positionIds },
  });

  revalidatePath('/team');
  revalidatePath(`/team/${input.personId}`);
  revalidatePath('/bookings');
}

/**
 * Add a position to a member's holdings. The position's department joins
 * their departments; nothing they already hold is given up.
 */
export async function assignPosition(input: { personId: string; positionId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);
  if (!(await employeeOf(who.studioId, input.personId))) throw new Error('Team member not found.');

  const current = await currentMembershipIds(who.studioId, input.personId);
  const assignment = await validateAssignment(
    who.studioId,
    { departmentIds: current.departmentIds, positionIds: [...current.positionIds, input.positionId] },
    input.personId,
  );
  await writeAssignment(who.studioId, input.personId, assignment.departmentIds, assignment.positionIds);

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action: 'amended', actor_id: who.personId,
    payload: { department_ids: assignment.departmentIds, position_ids: assignment.positionIds },
  });

  revalidatePath('/team');
  revalidatePath(`/team/${input.personId}`);
  revalidatePath('/bookings');
}

/** Give up one held position. Departments and other positions stand. */
export async function removePosition(input: { personId: string; positionId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);
  if (!(await employeeOf(who.studioId, input.personId))) throw new Error('Team member not found.');

  const current = await currentMembershipIds(who.studioId, input.personId);
  const assignment = await validateAssignment(
    who.studioId,
    {
      departmentIds: current.departmentIds,
      positionIds: current.positionIds.filter((id) => id !== input.positionId),
    },
    input.personId,
  );
  await writeAssignment(who.studioId, input.personId, assignment.departmentIds, assignment.positionIds);

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action: 'amended', actor_id: who.personId,
    payload: { department_ids: assignment.departmentIds, position_ids: assignment.positionIds },
  });

  revalidatePath('/team');
  revalidatePath(`/team/${input.personId}`);
  revalidatePath('/bookings');
}

/**
 * One member of the team.
 *
 * Scoped to somebody who WORKS here: `weave.people` holds a studio's clients
 * in the same table, and `/team/<id>` must not become a way to open one of
 * them. Somebody who has left still resolves — their page is where a studio
 * looks to see what they were on.
 */
export async function readMember(personId: string): Promise<TeamMember | null> {
  const who = await whoIsAsking();
  if (!who) return null;

  const today = new Date().toLocaleDateString('en-CA');

  const { data, error } = await db.from('people')
    .select(MEMBER_SELECT)
    .eq('id', personId)
    .eq('studio_id', who.studioId)
    .not('joined_at', 'is', null)
    .maybeSingle();

  if (error) {
    console.error('Failed to read that team member:', error);
    throw new Error('Could not read that team member');
  }
  if (!data) return null;

  const row = data as unknown as MemberRow;
  const memberships = await membershipsOf(who.studioId, [row.id]);
  return memberOf(
    row, today, await orgDayHours(who.studioId),
    memberships.departmentsByPerson.get(row.id) ?? [],
    memberships.positionsByPerson.get(row.id) ?? [],
  );
}

/** One booking somebody is on, for their own page. */
export type TheirWork = {
  bookingId: string;
  clientName: string | null;
  occasion: string | null;
  on: string | null;
  at: string | null;
  /** Where the booking is in production, read on the row as the coloured tag. */
  stage: BookingStage;
};

/**
 * What this person is on, soonest first.
 *
 * Read through `weave.crew`, which is the only record of who does the work.
 * Undated bookings sort last: a booking with no day is a real state and the
 * one somebody has to act on, so it is not hidden — it just does not pretend
 * to a place in a sequence of dates.
 */
export async function workOf(personId: string): Promise<TheirWork[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('crew')
    .select('booking:bookings(id, scheduled_for, at, stage, client:people(name))')
    .eq('studio_id', who.studioId)
    .eq('person_id', personId);

  if (error) {
    console.error('Failed to read what they are on:', error);
    return [];
  }

  const crewRows = (data ?? []) as unknown as {
    booking: {
      id: string;
      scheduled_for: string | null; at: string | null; stage: BookingStage;
      client: { name: string } | null;
    } | null;
  }[];
  const occasionsByBooking = await occasionRowsFor(
    who.studioId,
    crewRows.flatMap((row) => row.booking ? [row.booking.id] : []),
  );

  return crewRows
    .flatMap((row) => (row.booking ? [{
      bookingId: row.booking.id,
      clientName: row.booking.client?.name ?? null,
      occasion: occasionWords(occasionsByBooking.get(row.booking.id) ?? []),
      on: row.booking.scheduled_for,
      at: row.booking.at,
      stage: row.booking.stage,
    }] : []))
    .sort((a, b) => (a.on ?? '9999').localeCompare(b.on ?? '9999'));
}

/* ---- Departments ---------------------------------------------------------- */

type DepartmentRow = {
  id: string; name: string; description: string | null;
  head_person_id: string | null; status: 'active' | 'inactive';
  head: { name: string } | null;
};

export async function departments(): Promise<Department[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const [{ data, error }, { data: linksData }, { data: activeData }] = await Promise.all([
    db.from('departments')
      .select('id, name, description, head_person_id, status, head:people!departments_head_person_id_fkey(name)')
      .eq('studio_id', who.studioId)
      .order('name', { ascending: true }),
    db.from('people_departments')
      .select('department_id, person_id')
      .eq('studio_id', who.studioId),
    db.from('people')
      .select('id')
      .eq('studio_id', who.studioId)
      .not('joined_at', 'is', null)
      .is('left_at', null),
  ]);

  if (error) {
    console.error('Failed to read departments:', error);
    return [];
  }

  const activeIds = new Set(((activeData ?? []) as { id: string }[]).map((p) => p.id));
  const counts = new Map<string, number>();
  for (const row of (linksData ?? []) as { department_id: string; person_id: string }[]) {
    if (activeIds.has(row.person_id)) {
      counts.set(row.department_id, (counts.get(row.department_id) ?? 0) + 1);
    }
  }

  return ((data ?? []) as unknown as DepartmentRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    headPersonId: row.head_person_id,
    headName: row.head?.name ?? null,
    status: row.status,
    memberCount: counts.get(row.id) ?? 0,
  }));
}

export async function departmentById(id: string): Promise<Department | null> {
  const all = await departments();
  return all.find((d) => d.id === id) ?? null;
}

async function departmentNameTaken(studioId: string, name: string, exceptId?: string): Promise<boolean> {
  const { data } = await db.from('departments')
    .select('id, name')
    .eq('studio_id', studioId);
  return ((data ?? []) as { id: string; name: string }[])
    .some((d) => d.id !== exceptId && d.name.trim().toLowerCase() === name.trim().toLowerCase());
}

export async function createDepartment(input: {
  name: string; description?: string | null; headPersonId?: string | null;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('Give the department a name.');
  if (await departmentNameTaken(who.studioId, name)) throw new Error('A department with that name already exists.');

  if (input.headPersonId) {
    const head = await employeeOf(who.studioId, input.headPersonId);
    if (!head) throw new Error('Department head not found.');
  }

  const { data, error } = await db.from('departments').insert({
    studio_id: who.studioId,
    name,
    description: input.description?.trim() || null,
    head_person_id: input.headPersonId || null,
  }).select('id').single();

  if (error || !data) {
    console.error('Could not create department:', error);
    throw new Error('Could not create that department');
  }

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'department', subject_id: data.id,
    action: 'created', actor_id: who.personId, payload: { name },
  });

  revalidatePath('/team');
  return { id: data.id };
}

export async function updateDepartment(input: {
  id: string; name?: string; description?: string | null; headPersonId?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const patch: Record<string, string | null> = { updated_at: new Date().toISOString() };
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error('Give the department a name.');
    if (await departmentNameTaken(who.studioId, name, input.id)) {
      throw new Error('A department with that name already exists.');
    }
    patch.name = name;
  }
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.headPersonId !== undefined) {
    if (input.headPersonId) {
      const head = await employeeOf(who.studioId, input.headPersonId);
      if (!head) throw new Error('Department head not found.');
    }
    patch.head_person_id = input.headPersonId;
  }

  const { error } = await db.from('departments')
    .update(patch)
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not save that department');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'department', subject_id: input.id,
    action: 'amended', actor_id: who.personId, payload: patch,
  });

  revalidatePath('/team');
}

export async function setDepartmentStatus(input: { id: string; status: 'active' | 'inactive' }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  if (input.status === 'inactive') {
    const [{ data: links }, { data: activePeople }] = await Promise.all([
      db.from('people_departments')
        .select('person_id')
        .eq('studio_id', who.studioId)
        .eq('department_id', input.id),
      db.from('people')
        .select('id')
        .eq('studio_id', who.studioId)
        .not('joined_at', 'is', null)
        .is('left_at', null),
    ]);
    const activeIds = new Set(((activePeople ?? []) as { id: string }[]).map((p) => p.id));
    const count = ((links ?? []) as { person_id: string }[])
      .filter((row) => activeIds.has(row.person_id)).length;
    if (count > 0) {
      throw new Error(
        `${count} active employee${count === 1 ? ' is' : 's are'} still assigned to this department. Reassign ${count === 1 ? 'them' : 'them'} first.`,
      );
    }
  }

  const { error } = await db.from('departments')
    .update({ status: input.status, updated_at: new Date().toISOString() })
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'department', subject_id: input.id,
    action: input.status === 'inactive' ? 'deactivated' : 'activated',
    actor_id: who.personId, payload: {},
  });

  revalidatePath('/team');
}

/* ---- Positions ------------------------------------------------------------ */

type PositionRow = {
  id: string; department_id: string; title: string; description: string | null;
  status: 'active' | 'inactive';
  department: { name: string } | null;
};

export async function positions(): Promise<Position[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const [{ data, error }, { data: linksData }, { data: activeData }] = await Promise.all([
    db.from('positions')
      .select('id, department_id, title, description, status, department:departments(name)')
      .eq('studio_id', who.studioId)
      .order('title', { ascending: true }),
    db.from('people_positions')
      .select('position_id, person_id')
      .eq('studio_id', who.studioId),
    db.from('people')
      .select('id')
      .eq('studio_id', who.studioId)
      .not('joined_at', 'is', null)
      .is('left_at', null),
  ]);

  if (error) {
    console.error('Failed to read positions:', error);
    return [];
  }

  const activeIds = new Set(((activeData ?? []) as { id: string }[]).map((p) => p.id));
  const counts = new Map<string, number>();
  for (const row of (linksData ?? []) as { position_id: string; person_id: string }[]) {
    if (activeIds.has(row.person_id)) {
      counts.set(row.position_id, (counts.get(row.position_id) ?? 0) + 1);
    }
  }

  return ((data ?? []) as unknown as PositionRow[]).map((row) => ({
    id: row.id,
    departmentId: row.department_id,
    departmentName: row.department?.name ?? null,
    title: row.title,
    description: row.description,
    status: row.status,
    employeeCount: counts.get(row.id) ?? 0,
  }));
}

async function positionTitleTaken(departmentId: string, title: string, exceptId?: string): Promise<boolean> {
  const { data } = await db.from('positions')
    .select('id, title')
    .eq('department_id', departmentId);
  return ((data ?? []) as { id: string; title: string }[])
    .some((p) => p.id !== exceptId && p.title.trim().toLowerCase() === title.trim().toLowerCase());
}

export async function createPosition(input: {
  title: string; departmentId: string; description?: string | null;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const title = input.title.trim();
  if (!title) throw new Error('Give the position a title.');
  const department = await belongsToStudio('departments', who.studioId, input.departmentId);
  if (!department) throw new Error('Department not found.');
  if (await positionTitleTaken(input.departmentId, title)) {
    throw new Error('A position with that title already exists in this department.');
  }

  const { data, error } = await db.from('positions').insert({
    studio_id: who.studioId,
    department_id: input.departmentId,
    title,
    description: input.description?.trim() || null,
  }).select('id').single();

  if (error || !data) {
    console.error('Could not create position:', error);
    throw new Error('Could not create that position');
  }

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'position', subject_id: data.id,
    action: 'created', actor_id: who.personId, payload: { title },
  });

  revalidatePath('/team');
  return { id: data.id };
}

export async function updatePosition(input: {
  id: string; title?: string; description?: string | null; departmentId?: string;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const patch: Record<string, string | null> = { updated_at: new Date().toISOString() };

  const { data: current } = await db.from('positions')
    .select('department_id, title')
    .eq('id', input.id).eq('studio_id', who.studioId)
    .maybeSingle();
  const currentRow = current as { department_id: string; title: string } | null;
  if (!currentRow) throw new Error('Position not found.');

  const nextDepartmentId = input.departmentId ?? currentRow.department_id;
  const nextTitle = input.title !== undefined ? input.title.trim() : currentRow.title;
  if (!nextTitle) throw new Error('Give the position a title.');

  if (input.departmentId && input.departmentId !== currentRow.department_id) {
    const [{ data: holders }, { data: activePeople }] = await Promise.all([
      db.from('people_positions')
        .select('person_id')
        .eq('studio_id', who.studioId)
        .eq('position_id', input.id),
      db.from('people')
        .select('id')
        .eq('studio_id', who.studioId)
        .not('joined_at', 'is', null)
        .is('left_at', null),
    ]);
    const activeIds = new Set(((activePeople ?? []) as { id: string }[]).map((p) => p.id));
    const count = ((holders ?? []) as { person_id: string }[])
      .filter((row) => activeIds.has(row.person_id)).length;
    if (count > 0) {
      throw new Error('Employees hold this position. Reassign their positions before moving it to another department.');
    }
    const department = await belongsToStudio('departments', who.studioId, input.departmentId);
    if (!department) throw new Error('Department not found.');
    patch.department_id = input.departmentId;
  }
  if (await positionTitleTaken(nextDepartmentId, nextTitle, input.id)) {
    throw new Error('A position with that title already exists in this department.');
  }
  if (input.title !== undefined) patch.title = nextTitle;
  if (input.description !== undefined) patch.description = input.description?.trim() || null;

  const { error } = await db.from('positions')
    .update(patch)
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not save that position');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'position', subject_id: input.id,
    action: 'amended', actor_id: who.personId, payload: patch,
  });

  revalidatePath('/team');
}

export async function setPositionStatus(input: { id: string; status: 'active' | 'inactive' }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  const { error } = await db.from('positions')
    .update({ status: input.status, updated_at: new Date().toISOString() })
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'position', subject_id: input.id,
    action: input.status === 'inactive' ? 'deactivated' : 'activated',
    actor_id: who.personId, payload: {},
  });

  revalidatePath('/team');
}

/* ---- Employment status ----------------------------------------------------- */

/**
 * Move somebody between active, suspended and inactive.
 *
 * The timestamps are the facts and this only writes them: inactive sets
 * left_at, suspended sets suspended_at, active clears both. History —
 * bookings, attendance, events — is never touched.
 */
export async function setEmploymentStatus(input: {
  personId: string;
  status: 'active' | 'suspended' | 'inactive';
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requirePeopleManager(who.systemRole);

  if (input.status === 'inactive' && input.personId === who.personId) {
    throw new Error('You cannot take yourself off the team');
  }

  const now = new Date().toISOString();
  const patch: Record<string, string | null> =
    input.status === 'inactive' ? { left_at: now, suspended_at: null }
      : input.status === 'suspended' ? { suspended_at: now }
        : { left_at: null, suspended_at: null };

  const { error } = await db.from('people')
    .update(patch)
    .eq('id', input.personId).eq('studio_id', who.studioId)
    .not('joined_at', 'is', null);
  if (error) throw new Error('Could not do that');

  const action = input.status === 'inactive' ? 'left'
    : input.status === 'suspended' ? 'suspended' : 'rejoined';
  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'person', subject_id: input.personId,
    action, actor_id: who.personId, payload: { status: input.status },
  });

  revalidatePath('/team');
}

/* ---- Activity -------------------------------------------------------------- */

export type TeamActivityItem = {
  id: string;
  subjectType: string;
  subjectId: string;
  subjectName: string | null;
  action: string;
  actorName: string | null;
  at: string;
  payload: Record<string, unknown> | null;
};

async function subjectNames(
  studioId: string,
  rows: { subject_type: string; subject_id: string; payload: Record<string, unknown> | null }[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const ofType = (type: string) =>
    [...new Set(rows.filter((r) => r.subject_type === type).map((r) => r.subject_id))];

  const [people, depts, pos] = await Promise.all([
    ofType('person').length
      ? db.from('people').select('id, name').eq('studio_id', studioId).in('id', ofType('person'))
      : Promise.resolve({ data: [] }),
    ofType('department').length
      ? db.from('departments').select('id, name').eq('studio_id', studioId).in('id', ofType('department'))
      : Promise.resolve({ data: [] }),
    ofType('position').length
      ? db.from('positions').select('id, title').eq('studio_id', studioId).in('id', ofType('position'))
      : Promise.resolve({ data: [] }),
  ]);
  for (const p of (people.data ?? []) as { id: string; name: string }[]) names.set(p.id, p.name);
  for (const d of (depts.data ?? []) as { id: string; name: string }[]) names.set(d.id, d.name);
  for (const p of (pos.data ?? []) as { id: string; title: string }[]) names.set(p.id, p.title);
  for (const row of rows) {
    const fromPayload = row.payload?.personName ?? row.payload?.name ?? row.payload?.title;
    if (typeof fromPayload === 'string' && !names.has(row.subject_id)) names.set(row.subject_id, fromPayload);
  }
  return names;
}

/** One employee's activity, newest first. */
export async function personActivity(personId: string, limit = 20): Promise<TeamActivityItem[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('events')
    .select('id, subject_type, subject_id, action, at, payload, actor:people(name)')
    .eq('studio_id', who.studioId)
    .eq('subject_type', 'person')
    .eq('subject_id', personId)
    .order('at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Failed to read that team member activity:', error);
    return [];
  }

  const rows = ((data ?? []) as unknown as {
    id: string; subject_type: string; subject_id: string; action: string; at: string;
    payload: Record<string, unknown> | null;
    actor: { name: string } | null;
  }[]);
  const names = await subjectNames(who.studioId, rows);
  return rows.map((row) => ({
    id: row.id,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    subjectName: names.get(row.subject_id) ?? null,
    action: row.action,
    actorName: row.actor?.name ?? null,
    at: row.at,
    payload: row.payload,
  }));
}

/** Organisational activity, newest first, off the events the module already writes. */
export async function teamActivity(limit = 10): Promise<TeamActivityItem[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('events')
    .select('id, subject_type, subject_id, action, at, payload, actor:people(name)')
    .eq('studio_id', who.studioId)
    .in('subject_type', ['person', 'department', 'position', 'attendance'])
    .order('at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Failed to read team activity:', error);
    return [];
  }

  const rows = ((data ?? []) as unknown as {
    id: string; subject_type: string; subject_id: string; action: string; at: string;
    payload: Record<string, unknown> | null;
    actor: { name: string } | null;
  }[]);
  const names = await subjectNames(who.studioId, rows);
  return rows.map((row) => ({
    id: row.id,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    subjectName: names.get(row.subject_id) ?? null,
    action: row.action,
    actorName: row.actor?.name ?? null,
    at: row.at,
    payload: row.payload,
  }));
}
