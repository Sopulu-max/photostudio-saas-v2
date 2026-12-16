'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AvatarControls } from '@/components/AvatarControls';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  amendMember, setEmploymentStatus,
} from '@/weave/team/actions';
import {
  EMPLOYMENT_TYPES, SYSTEM_ROLES, employmentStatusOf, sayLeaving,
  type EmploymentType, type SystemRole, type TeamMember,
} from '@/weave/team/shape';

/**
 * Changing somebody who works here.
 *
 * Its own page, because the page about a person should be about the person:
 * a form this size sitting under their name made the profile into a settings
 * screen, and the thing a studio comes to look at — what they are carrying —
 * was pushed above a card twice its height.
 *
 * THE ROLE IS CHANGED HERE. Putting somebody on a booking fills a blank role, because that is the
 * moment a studio first needs the word, but it will not overwrite one — and
 * the crew panel says it is changed on the team page, so this is what that
 * promise means. A configured position supersedes the free-text role.
 */
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function EditMember({ member, face, departments, positions, managers, defaultDays, canAssignSystemRole }: {
  member: TeamMember;
  face: string | null;
  departments: { id: string; name: string }[];
  positions: { id: string; title: string; departmentId: string }[];
  managers: { id: string; name: string }[];
  /** The organisation's configured working days, offered when this member has none recorded yet. */
  defaultDays: number[];
  canAssignSystemRole: boolean;
}) {
  const initialDays = member.workingDays ?? defaultDays;
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [departmentIds, setDepartmentIds] = useState<string[]>(() => member.departments.map((d) => d.id));
  const [positionIds, setPositionIds] = useState<string[]>(() => member.positions.map((p) => p.id));

  const status = employmentStatusOf(member);
  const positionOptions = departmentIds.length > 0
    ? positions.filter((p) => departmentIds.includes(p.departmentId))
    : positions;

  function toggleDepartment(id: string, checked: boolean) {
    setDepartmentIds((current) => (checked ? [...current, id] : current.filter((d) => d !== id)));
    if (!checked) {
      setPositionIds((current) => current.filter((pid) => {
        const held = positions.find((p) => p.id === pid);
        return held && held.departmentId !== id;
      }));
    }
  }

  function togglePosition(position: { id: string; departmentId: string }, checked: boolean) {
    setPositionIds((current) => (checked ? [...current, position.id] : current.filter((p) => p !== position.id)));
    if (checked) {
      setDepartmentIds((current) => (
        current.includes(position.departmentId) ? current : [...current, position.departmentId]
      ));
    }
  }

  const run = (fn: () => Promise<unknown>) => {
    setProblem(null);
    start(async () => {
      try { await fn(); } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  };

  return (
    <div className="q-stack q-stack-md">
      <section className="q-card q-stack q-stack-sm">
        <h2 className="q-reading">Picture</h2>
        <div className="q-row q-row-sm">
          <PersonAvatar name={member.name} url={face} large />
          <AvatarControls target={{ kind: 'team', personId: member.id }}
            hasAvatar={Boolean(member.avatarPath)} disabled={working} />
        </div>
      </section>

      <section className="q-card q-stack q-stack-sm">
        <form
          className="q-stack q-stack-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            run(async () => {
              await amendMember({
                personId: member.id,
                name: String(form.get('name') ?? ''),
                email: String(form.get('email') ?? ''),
                phone: String(form.get('phone') ?? ''),
                address: String(form.get('address') ?? ''),
                departmentIds,
                positionIds,
                managerId: String(form.get('managerId') ?? '') || null,
                employmentType: (String(form.get('employmentType') ?? '') || null) as EmploymentType | null,
                joinedOn: String(form.get('joinedOn') ?? '') || null,
                workingDays: form.getAll('workingDays').map(Number),
                systemRole: canAssignSystemRole
                  ? (String(form.get('systemRole') ?? '') || null) as SystemRole | null
                  : undefined,
              });
              router.push(`/team/${member.id}`);
            });
          }}
        >
          <div className="q-people-form-grid">
            <div className="q-field">
              <label className="q-label" htmlFor="name">Name</label>
              <input
                className="q-input" id="name" name="name"
                defaultValue={member.name} disabled={working}
              />
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="joinedOn">Date joined</label>
              <input
                className="q-input" id="joinedOn" name="joinedOn" type="date"
                defaultValue={member.joinedAt.slice(0, 10)} disabled={working}
              />
            </div>
          </div>

          <div className="q-people-form-grid">
            <fieldset className="q-field">
              <legend className="q-label">Departments</legend>
              {departments.length > 0 ? (
                <span className="q-row q-row-sm" role="group" aria-label="Departments">
                  {departments.map((d) => (
                    <label key={d.id} className="q-meta">
                      <input
                        type="checkbox" checked={departmentIds.includes(d.id)} disabled={working}
                        onChange={(event) => toggleDepartment(d.id, event.target.checked)}
                      />{' '}
                      {d.name}
                    </label>
                  ))}
                </span>
              ) : <span className="q-meta-sm">No departments</span>}
            </fieldset>
            <fieldset className="q-field">
              <legend className="q-label">Positions</legend>
              {positionOptions.length > 0 ? (
                <span className="q-row q-row-sm" role="group" aria-label="Positions">
                  {positionOptions.map((p) => (
                    <label key={p.id} className="q-meta">
                      <input
                        type="checkbox" checked={positionIds.includes(p.id)} disabled={working}
                        onChange={(event) => togglePosition(p, event.target.checked)}
                      />{' '}
                      {p.title}
                    </label>
                  ))}
                </span>
              ) : <span className="q-meta-sm">No positions</span>}
            </fieldset>
            <div className="q-field">
              <label className="q-label" htmlFor="managerId">Reporting manager</label>
              <select
                className="q-input" id="managerId" name="managerId" disabled={working}
                defaultValue={member.managerId ?? ''}
              >
                <option value="">None assigned</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="employmentType">Employment type</label>
              <select
                className="q-input" id="employmentType" name="employmentType" disabled={working}
                defaultValue={member.employmentType ?? 'full-time'}
              >
                {EMPLOYMENT_TYPES.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <fieldset className="q-field q-people-form-wide">
              <legend className="q-label">Working days</legend>
              <span className="q-row q-row-sm" role="group" aria-label="Working days">
                {DAY_LABELS.map((label, i) => (
                  <label key={label} className="q-meta">
                    <input
                      type="checkbox" name="workingDays" value={i + 1} disabled={working}
                      defaultChecked={initialDays.includes(i + 1)}
                    />{' '}
                    {label}
                  </label>
                ))}
              </span>
              <span className="q-meta-sm">Days this member works. Unticked days are days off; no ticks means no schedule.</span>
            </fieldset>
            {canAssignSystemRole && (
              <div className="q-field">
                <label className="q-label" htmlFor="systemRole">System access</label>
                <select
                  className="q-input" id="systemRole" name="systemRole" disabled={working}
                  defaultValue={member.systemRole}
                >
                  {SYSTEM_ROLES.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <span className="q-meta-sm">Application access, independent of position.</span>
              </div>
            )}
          </div>

          <div className="q-field">
            <label className="q-label" htmlFor="email">Email</label>
            <input
              className="q-input" id="email" name="email" type="email"
              defaultValue={member.email ?? ''} disabled={working}
            />
          </div>

          <div className="q-field">
            <label className="q-label" htmlFor="phone">Phone</label>
            <input
              className="q-input" id="phone" name="phone" type="tel"
              defaultValue={member.phone ?? ''} disabled={working}
            />
          </div>

          <div className="q-field">
            <label className="q-label" htmlFor="address">Address</label>
            <textarea
              className="q-input" id="address" name="address" rows={2}
              defaultValue={member.address ?? ''} disabled={working}
            />
          </div>

          <div className="q-row q-row-between">
            <span className="q-meta">{working ? 'Saving' : said ?? ''}</span>
            <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
              Save
            </button>
          </div>
        </form>
      </section>

      <section className="q-card q-stack q-stack-sm">
        <h2 className="q-reading">
          {status === 'active' ? 'Works here' : status === 'suspended' ? 'Suspended' : 'No longer works here'}
        </h2>
        <span className="q-row q-row-sm">
          {status === 'active' && (
            <>
              <button
                type="button" className="q-btn q-btn-ghost q-btn-sm q-start-btn" disabled={working}
                onClick={() => {
                  if (!window.confirm('Suspend this employee? Sign-in and crew assignment stop until reinstated.')) return;
                  run(async () => {
                    await setEmploymentStatus({ personId: member.id, status: 'suspended' });
                    router.refresh();
                  });
                }}
              >
                Suspend employee
              </button>
              <button
                type="button" className="q-btn q-btn-ghost q-btn-sm q-start-btn" disabled={working}
                onClick={() => {
                  /*
                   * Not a block. A studio knows its own business and somebody can
                   * go with bookings still on the books; what must not happen is
                   * finding out afterwards that they were on next week's wedding.
                   */
                  const warn = sayLeaving(member);
                  setSaid(warn ? `${warn} They stay on them.` : null);
                  if (!window.confirm('Mark this employee as left?')) return;
                  run(async () => {
                    await setEmploymentStatus({ personId: member.id, status: 'inactive' });
                    router.refresh();
                  });
                }}
              >
                Mark as left
              </button>
            </>
          )}
          {status === 'suspended' && (
            <>
              <button
                type="button" className="q-btn q-btn-secondary q-btn-sm q-start-btn" disabled={working}
                onClick={() => run(async () => {
                  await setEmploymentStatus({ personId: member.id, status: 'active' });
                  router.refresh();
                })}
              >
                Reinstate employee
              </button>
              <button
                type="button" className="q-btn q-btn-ghost q-btn-sm q-start-btn" disabled={working}
                onClick={() => {
                  if (!window.confirm('Mark this employee as left?')) return;
                  run(async () => {
                    await setEmploymentStatus({ personId: member.id, status: 'inactive' });
                    router.refresh();
                  });
                }}
              >
                Mark as left
              </button>
            </>
          )}
          {status === 'inactive' && (
            <button
              type="button" className="q-btn q-btn-secondary q-btn-sm q-start-btn" disabled={working}
              onClick={() => run(async () => {
                await setEmploymentStatus({ personId: member.id, status: 'active' });
                router.refresh();
              })}
            >
              Return to team
            </button>
          )}
        </span>
        {said && <p className="q-note">{said}</p>}
      </section>

      {problem && <p className="q-note q-note-bad">{problem}</p>}
    </div>
  );
}
