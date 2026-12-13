'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { amendMember, setDepartmentStatus } from '@/weave/team/actions';
import type { OrgStatus } from '@/weave/team/shape';

export function DeptAssignForm({ departmentId, employees }: {
  departmentId: string;
  employees: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const form = new FormData(event.currentTarget);
    const personId = String(form.get('personId') ?? '');
    if (!personId) {
      setProblem('Select an employee.');
      return;
    }
    start(async () => {
      try {
        await amendMember({ personId, departmentId, positionId: null });
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  if (employees.length === 0) return null;

  return (
    <form className="q-row q-row-sm" onSubmit={onSubmit}>
      <label className="q-people-filter">
        <span className="q-people-facet-label">Add employee</span>
        <select className="q-input q-input-sm q-people-filter-select" name="personId" disabled={working} defaultValue="">
          <option value="" disabled>Select employee</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
      </label>
      <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
        {working ? 'Assigning' : 'Assign'}
      </button>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </form>
  );
}

export function DeptStatusButton({ id, status }: { id: string; status: OrgStatus }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function run() {
    setProblem(null);
    start(async () => {
      try {
        await setDepartmentStatus({ id, status: status === 'active' ? 'inactive' : 'active' });
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <div className="q-stack q-stack-xs">
      <button
        type="button"
        className="q-btn q-btn-ghost q-btn-sm q-start-btn"
        disabled={working}
        onClick={() => {
          if (status === 'active' && !window.confirm('Deactivate this department? Employees assigned to it must be reassigned first.')) return;
          run();
        }}
      >
        {working ? 'Saving' : status === 'active' ? 'Deactivate department' : 'Activate department'}
      </button>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}
