'use client';

import Link from 'next/link';
import { ArrowDown, ArrowUp, ArrowUpRight, Plus, Search, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  departmentNamesOf, EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, employmentStatusOf, positionTitlesOf,
  sayEmploymentStatus, sayLoad, type EmploymentStatus, type EmploymentType, type TeamMember,
} from '@/weave/team/shape';
import {
  applyPeopleFilters, hasPeopleFilters,
  type PeopleFilters, type PeopleSort,
} from '@/weave/team/register';

export function EmploymentStatusTag({ member }: { member: TeamMember }) {
  const status = employmentStatusOf(member);
  return (
    <span className="q-team-status" data-status={status}>
      {sayEmploymentStatus(status)}
    </span>
  );
}

const pageSize = 24;

type DisplayView = 'list' | 'table';

const displayViews: { id: DisplayView; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'table', label: 'Table' },
];

const sortOptions: { value: PeopleSort; label: string }[] = [
  { value: 'name', label: 'Name A–Z' },
  { value: 'recent', label: 'Recently joined' },
  { value: 'serving', label: 'Longest serving' },
  { value: 'bookings', label: 'Most bookings ahead' },
];

const joinedDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function assignmentLine(member: TeamMember): string {
  const parts = [
    member.employeeCode,
    departmentNamesOf(member),
    positionTitlesOf(member),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Unassigned';
}

function contactLine(member: TeamMember): string | null {
  const parts = [member.email, member.phone].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function PeopleRow({ member, faceUrl }: { member: TeamMember; faceUrl: string | null }) {
  const contact = contactLine(member);
  return (
    <li>
      <Link className="q-people-row q-plain-link" href={`/team/${member.id}`}>
        <PersonAvatar name={member.name} url={faceUrl} />
        <span className="q-people-row-main">
          <strong>{member.name}</strong>
          <span className="q-people-row-assignment">{assignmentLine(member)}</span>
          <span className={contact ? 'q-people-row-contact' : 'q-people-row-contact q-people-row-absent'}>
            {contact ?? 'No contact details'}
          </span>
        </span>
        <span className="q-people-row-side">
          <EmploymentStatusTag member={member} />
          <span className="q-people-row-load">{sayLoad(member)}</span>
        </span>
        <span className="q-people-row-open">
          <ArrowUpRight size={16} aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

function SortArrow({ active, ascending }: { active: boolean; ascending: boolean }) {
  if (!active) return null;
  const Icon = ascending ? ArrowUp : ArrowDown;
  return <Icon className="q-people-sort-arrow" size={12} aria-hidden="true" />;
}

export function PeopleRegister({ members, faces, departmentOptions, positionOptions, canManage }: {
  members: TeamMember[];
  faces: Record<string, string | null>;
  departmentOptions: { id: string; name: string }[];
  positionOptions: { id: string; title: string; departmentId: string }[];
  canManage: boolean;
}) {
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [positionId, setPositionId] = useState('all');
  const [status, setStatus] = useState<EmploymentStatus | 'all'>('all');
  const [type, setType] = useState<EmploymentType | 'all'>('all');
  const [sort, setSort] = useState<PeopleSort>('name');
  const [display, setDisplay] = useState<DisplayView>('list');
  const [limit, setLimit] = useState(pageSize);

  const filters = useMemo<PeopleFilters>(
    () => ({ query, departmentId, positionId, status, type, sort }),
    [query, departmentId, positionId, status, type, sort],
  );
  const matches = useMemo(() => applyPeopleFilters(members, filters), [members, filters]);
  const filtered = hasPeopleFilters(filters);
  const visible = matches.slice(0, limit);

  function resetLimit() {
    setLimit(pageSize);
  }

  function clearFilters() {
    setQuery('');
    setDepartmentId('all');
    setPositionId('all');
    setStatus('all');
    setType('all');
    resetLimit();
  }

  const positionSelectOptions = departmentId !== 'all' && departmentId !== 'none'
    ? positionOptions.filter((p) => p.departmentId === departmentId)
    : positionOptions;

  const columns: { label: string; sort?: PeopleSort; toggle?: PeopleSort; ascending?: boolean }[] = [
    { label: 'Employee', sort: 'name', ascending: true },
    { label: 'Department' },
    { label: 'Position' },
    { label: 'Status' },
    { label: 'Type' },
    { label: 'Joined', sort: 'recent', toggle: 'serving' },
    { label: 'Bookings ahead', sort: 'bookings' },
  ];

  const isActiveSort = (s?: PeopleSort, t?: PeopleSort) =>
    s !== undefined && (sort === s || sort === t);

  return (
    <section aria-label="People register" className="q-people-register">
      <div className="q-people-toolbar">
        <div className="q-people-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search people"
            placeholder="Search name, email, phone, employee ID"
            value={query}
            onChange={(event) => { setQuery(event.target.value); resetLimit(); }}
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); resetLimit(); }}>
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="q-people-toolbar-end">
          <label className="q-people-filter">
            <span className="q-people-facet-label">Sort</span>
            <select
              className="q-input q-input-sm q-people-sort-select"
              aria-label="Sort people"
              value={sort}
              onChange={(event) => { setSort(event.target.value as PeopleSort); resetLimit(); }}
            >
              {sortOptions.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <div className="q-seg" role="group" aria-label="View">
            {displayViews.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={display === id ? 'q-seg-pick q-seg-on' : 'q-seg-pick'}
                aria-pressed={display === id}
                onClick={() => setDisplay(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {canManage && (
            <Link className="q-btn q-btn-primary q-btn-sm" href="/team/new">
              <Plus size={16} aria-hidden="true" /> Add employee
            </Link>
          )}

          {filtered && (
            <button type="button" className="q-btn q-btn-ghost q-btn-sm" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="q-people-toolbar q-people-toolbar-facets">
        <label className="q-people-filter">
          <span className="q-people-facet-label">Department</span>
          <select
            className="q-input q-input-sm q-people-filter-select"
            aria-label="Department filter"
            value={departmentId}
            onChange={(event) => { setDepartmentId(event.target.value); setPositionId('all'); resetLimit(); }}
          >
            <option value="all">All departments</option>
            <option value="none">Unassigned</option>
            {departmentOptions.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>

        <label className="q-people-filter">
          <span className="q-people-facet-label">Position</span>
          <select
            className="q-input q-input-sm q-people-filter-select"
            aria-label="Position filter"
            value={positionId}
            onChange={(event) => { setPositionId(event.target.value); resetLimit(); }}
          >
            <option value="all">All positions</option>
            <option value="none">No position</option>
            {positionSelectOptions.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
        </label>

        <label className="q-people-filter">
          <span className="q-people-facet-label">Employment status</span>
          <select
            className="q-input q-input-sm q-people-filter-select"
            aria-label="Employment status filter"
            value={status}
            onChange={(event) => { setStatus(event.target.value as EmploymentStatus | 'all'); resetLimit(); }}
          >
            <option value="all">All statuses</option>
            {EMPLOYMENT_STATUSES.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>

        <label className="q-people-filter">
          <span className="q-people-facet-label">Employment type</span>
          <select
            className="q-input q-input-sm q-people-filter-select"
            aria-label="Employment type filter"
            value={type}
            onChange={(event) => { setType(event.target.value as EmploymentType | 'all'); resetLimit(); }}
          >
            <option value="all">All types</option>
            {EMPLOYMENT_TYPES.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </div>

      {matches.length === 0 ? (
        <div className="q-people-empty" role="status">
          {members.length === 0
            ? <Users size={26} strokeWidth={1.5} aria-hidden="true" />
            : <Search size={26} strokeWidth={1.5} aria-hidden="true" />}
          <p>{members.length === 0 ? 'No employees' : 'No matching employees'}</p>
          {filtered && (
            <button className="q-btn q-btn-ghost q-btn-sm" type="button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : display === 'list' ? (
        <ul className="q-people-rows" aria-label="Employees">
          {visible.map((member) => (
            <PeopleRow key={member.id} member={member} faceUrl={faces[member.id] ?? null} />
          ))}
        </ul>
      ) : (
        <div className="q-people-table-wrap">
          <table className="q-people-table">
            <thead>
              <tr>
                {columns.map((column) => {
                  const active = isActiveSort(column.sort, column.toggle);
                  const descending = active && !(column.ascending ?? false);
                  return (
                    <th
                      key={column.label}
                      scope="col"
                      aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}
                    >
                      {column.sort ? (
                        <button
                          type="button"
                          className="q-people-th-sort"
                          aria-label={`Sort by ${column.label.toLowerCase()}`}
                          onClick={() => { setSort(active && column.toggle ? column.toggle : column.sort!); resetLimit(); }}
                        >
                          {column.label}
                          <SortArrow active={active} ascending={column.ascending ?? false} />
                        </button>
                      ) : column.label}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((member) => (
                <tr key={member.id}>
                  <td>
                    <Link className="q-people-cell-link q-plain-link" href={`/team/${member.id}`}>
                      <span className="q-people-cell-client">
                        <PersonAvatar name={member.name} url={faces[member.id] ?? null} />
                        <span className="q-people-cell-main">
                          <strong>{member.name}</strong>
                          <span>{member.employeeCode ?? member.email ?? member.phone ?? 'No contact details'}</span>
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td>{departmentNamesOf(member) ?? 'Unassigned'}</td>
                  <td>{positionTitlesOf(member) ?? 'No position'}</td>
                  <td><EmploymentStatusTag member={member} /></td>
                  <td>{member.employmentType ? EMPLOYMENT_TYPES.find((t) => t.value === member.employmentType)?.label : 'Full-time'}</td>
                  <td>
                    <time dateTime={member.joinedAt}>{joinedDay.format(new Date(member.joinedAt))}</time>
                  </td>
                  <td>{member.booked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {matches.length > limit && (
        <div className="q-people-more">
          <span>{Math.min(limit, matches.length)} of {matches.length} employees</span>
          <button className="q-btn q-btn-secondary q-btn-sm" type="button" onClick={() => setLimit(limit + pageSize)}>
            Show more
          </button>
        </div>
      )}
    </section>
  );
}
