'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { addToTeam } from '@/weave/team/actions';
import {
  EMPLOYMENT_TYPES, SYSTEM_ROLES, type EmploymentType, type SystemRole,
} from '@/weave/team/shape';

type Option = { id: string; name: string };

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function AddEmployee({ departments, positions, managers, defaultDays, canAssignSystemRole }: {
  departments: Option[];
  positions: { id: string; title: string; departmentId: string }[];
  managers: Option[];
  /** The organisation's configured working days, offered as this member's starting pattern. */
  defaultDays: number[];
  canAssignSystemRole: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [positionIds, setPositionIds] = useState<string[]>([]);

  /* Positions on offer follow the departments ticked; with none ticked, all are. */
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

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const form = new FormData(event.currentTarget);
    const name = ['firstName', 'lastName', 'otherNames']
      .map((key) => String(form.get(key) ?? '').trim())
      .filter(Boolean)
      .join(' ');
    if (!name) {
      setProblem('Enter a name.');
      return;
    }
    start(async () => {
      try {
        const { id } = await addToTeam({
          name,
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
            : null,
        });
        router.push(`/team/${id}`);
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-md" onSubmit={onSubmit}>
      <section className="q-card q-stack q-stack-sm" aria-labelledby="new-personal-heading">
        <h2 id="new-personal-heading" className="q-reading">Personal information</h2>
        <div className="q-people-form-grid">
          <div className="q-field">
            <label className="q-label" htmlFor="firstName">First name</label>
            <input className="q-input" id="firstName" name="firstName" autoFocus disabled={working} />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="lastName">Last name</label>
            <input className="q-input" id="lastName" name="lastName" disabled={working} />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="otherNames">Other names</label>
            <input className="q-input" id="otherNames" name="otherNames" disabled={working} />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="phone">Phone number</label>
            <input className="q-input" id="phone" name="phone" type="tel" disabled={working} />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="email">Email address</label>
            <input className="q-input" id="email" name="email" type="email" disabled={working} />
          </div>
          <div className="q-field q-people-form-wide">
            <label className="q-label" htmlFor="address">Address</label>
            <textarea className="q-input" id="address" name="address" rows={2} disabled={working} />
          </div>
        </div>
        <p className="q-meta">A photograph can be added on the profile after saving.</p>
      </section>

      <section className="q-card q-stack q-stack-sm" aria-labelledby="new-employment-heading">
        <h2 id="new-employment-heading" className="q-reading">Employment information</h2>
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
            <label className="q-label" htmlFor="employmentType">Employment type</label>
            <select className="q-input" id="employmentType" name="employmentType" disabled={working} defaultValue="full-time">
              {EMPLOYMENT_TYPES.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="joinedOn">Date joined</label>
            <input className="q-input" id="joinedOn" name="joinedOn" type="date" disabled={working} />
          </div>
        </div>
        <p className="q-meta">Employee ID is generated when the employee is saved.</p>
      </section>

      <section className="q-card q-stack q-stack-sm" aria-labelledby="new-org-heading">
        <h2 id="new-org-heading" className="q-reading">Organisational information</h2>
        <div className="q-people-form-grid">
          <div className="q-field">
            <label className="q-label" htmlFor="managerId">Reporting manager</label>
            <select className="q-input" id="managerId" name="managerId" disabled={working}>
              <option value="">No manager assigned</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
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
                    defaultChecked={defaultDays.includes(i + 1)}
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
              <select className="q-input" id="systemRole" name="systemRole" disabled={working} defaultValue="staff">
                {SYSTEM_ROLES.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <span className="q-meta-sm">Application access, independent of position.</span>
            </div>
          )}
        </div>
      </section>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-row q-row-between">
        <span className="q-meta">{working ? 'Saving' : ''}</span>
        <button className="q-btn q-btn-primary" type="submit" disabled={working}>
          {working ? 'Saving' : 'Add employee'}
        </button>
      </div>
    </form>
  );
}
