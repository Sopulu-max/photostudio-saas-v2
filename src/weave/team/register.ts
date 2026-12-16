import {
  employmentStatusOf, sayEmploymentStatus,
  type EmploymentStatus, type EmploymentType, type TeamMember,
} from './shape';

/**
 * The people directory, filtered.
 *
 * Employees are people to find and place, not a pipeline: search by name
 * or contact detail, narrow by department, position, employment status or
 * type. Pure, so the filtering can be pinned without a browser.
 */

export type PeopleSort = 'name' | 'recent' | 'serving' | 'bookings';

export type PeopleFilters = {
  query: string;
  /** 'all', a department id, or 'none' for unassigned. */
  departmentId: string;
  positionId: string;
  status: EmploymentStatus | 'all';
  type: EmploymentType | 'all';
  sort: PeopleSort;
};

/** Every term must land somewhere: name, contact, code, department, position, manager, status. */
export function matchesSearch(member: TeamMember, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [
    member.name, member.email, member.phone, member.employeeCode,
    ...member.departments.map((d) => d.name),
    ...member.positions.map((p) => p.title),
    member.managerName,
    sayEmploymentStatus(employmentStatusOf(member)),
  ].filter(Boolean).join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function filterPeople(members: TeamMember[], filters: PeopleFilters): TeamMember[] {
  return members.filter((member) => {
    if (filters.departmentId === 'none' && member.departments.length > 0) return false;
    if (filters.departmentId !== 'all' && filters.departmentId !== 'none'
      && !member.departments.some((d) => d.id === filters.departmentId)) return false;
    if (filters.positionId === 'none' && member.positions.length > 0) return false;
    if (filters.positionId !== 'all' && filters.positionId !== 'none'
      && !member.positions.some((p) => p.id === filters.positionId)) return false;
    if (filters.status !== 'all' && employmentStatusOf(member) !== filters.status) return false;
    if (filters.type !== 'all' && (member.employmentType ?? 'full-time') !== filters.type) return false;
    return matchesSearch(member, filters.query);
  });
}

export function comparePeople(a: TeamMember, b: TeamMember, sort: PeopleSort): number {
  switch (sort) {
    case 'recent':
      return b.joinedAt.localeCompare(a.joinedAt);
    case 'serving':
      return a.joinedAt.localeCompare(b.joinedAt);
    case 'bookings':
      return b.booked - a.booked || a.name.localeCompare(b.name);
    case 'name':
    default:
      return a.name.localeCompare(b.name);
  }
}

export function applyPeopleFilters(members: TeamMember[], filters: PeopleFilters): TeamMember[] {
  return [...filterPeople(members, filters)].sort((a, b) => comparePeople(a, b, filters.sort));
}

export function hasPeopleFilters(filters: PeopleFilters): boolean {
  return filters.departmentId !== 'all' || filters.positionId !== 'all'
    || filters.status !== 'all' || filters.type !== 'all' || filters.query.trim() !== '';
}
