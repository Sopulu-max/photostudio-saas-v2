'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { addToTeam } from '@/weave/team/actions';
import {
  EMPLOYMENT_TYPES, SYSTEM_ROLES, type EmploymentType, type SystemRole, type WorkSchedule,
} from '@/weave/team/shape';

type Option = { id: string; name: string };

export function AddEmployee({ departments, positions, managers, schedules, canAssignSystemRole }: {
  departments: Option[];
  positions: { id: string; title: string; departmentId: string }[];
  managers: Option[];
  schedules: WorkSchedule[];
  canAssignSystemRole: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [departmentId, setDepartmentId] = useState('');

  const positionOptions = departmentId
    ? positions.filter((p) => p.departmentId === departmentId)
    : positions;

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
          departmentId: String(form.get('departmentId') ?? '') || null,
          positionId: String(form.get('positionId') ?? '') || null,
          managerId: String(form.get('managerId') ?? '') || null,
          employmentType: (String(form.get('employmentType') ?? '') || null) as EmploymentType | null,
          joinedOn: String(form.get('joinedOn') ?? '') || null,
          workScheduleId: String(form.get('workScheduleId') ?? '') || null,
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
          <div className="q-field">
            <label className="q-label" htmlFor="departmentId">Department</label>
            <select
              className="q-input" id="departmentId" name="departmentId" disabled={working}
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
            >
              <option value="">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="positionId">Position</label>
            <select className="q-input" id="positionId" name="positionId" disabled={working}>
              <option value="">No position</option>
              {positionOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </div>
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
          <div className="q-field">
            <label className="q-label" htmlFor="workScheduleId">Work schedule</label>
            <select className="q-input" id="workScheduleId" name="workScheduleId" disabled={working}>
              <option value="">No schedule assigned</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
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
