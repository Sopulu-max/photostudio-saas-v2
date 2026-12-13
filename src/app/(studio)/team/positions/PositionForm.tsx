'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { amendMember, createPosition, setPositionStatus, updatePosition } from '@/weave/team/actions';
import type { OrgStatus, Position } from '@/weave/team/shape';

export function PositionForm({ departments, initial }: {
  departments: { id: string; name: string }[];
  initial: Position | null;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '');
    const departmentId = String(form.get('departmentId') ?? '');
    const description = String(form.get('description') ?? '');
    start(async () => {
      try {
        if (initial) {
          await updatePosition({ id: initial.id, title, departmentId, description });
          router.push(`/team/positions/${initial.id}`);
        } else {
          const { id } = await createPosition({ title, departmentId, description });
          router.push(`/team/positions/${id}`);
        }
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-md" onSubmit={onSubmit}>
      <section className="q-card q-stack q-stack-sm" aria-labelledby="position-form-heading">
        <h2 id="position-form-heading" className="q-reading">
          {initial ? 'Position details' : 'New position'}
        </h2>
        <div className="q-people-form-grid">
          <div className="q-field">
            <label className="q-label" htmlFor="pos-title">Position title</label>
            <input
              className="q-input" id="pos-title" name="title" autoFocus disabled={working}
              defaultValue={initial?.title ?? ''}
              placeholder="Lead Photographer"
            />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="pos-dept">Department</label>
            <select
              className="q-input" id="pos-dept" name="departmentId" disabled={working}
              defaultValue={initial?.departmentId ?? ''}
              required
            >
              <option value="" disabled>Select department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="q-field q-people-form-wide">
            <label className="q-label" htmlFor="pos-desc">Description</label>
            <textarea
              className="q-input" id="pos-desc" name="description" rows={3} disabled={working}
              defaultValue={initial?.description ?? ''}
            />
          </div>
        </div>
        <p className="q-meta">A position is a job, not application access. System access is assigned separately.</p>
      </section>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-row q-row-between">
        <span className="q-meta">{working ? 'Saving' : ''}</span>
        <button className="q-btn q-btn-primary" type="submit" disabled={working}>
          {working ? 'Saving' : initial ? 'Save position' : 'Create position'}
        </button>
      </div>
    </form>
  );
}

/**
 * Put an employee into this position. Their department follows the
 * position's department — a position lives in one department, so holding
 * it in another would be a contradiction the server refuses.
 */
export function PositionAssignForm({ positionId, departmentId, departmentName, employees }: {
  positionId: string;
  departmentId: string;
  departmentName: string | null;
  employees: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  if (employees.length === 0) return null;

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
        await amendMember({ personId, positionId, departmentId });
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-xs" onSubmit={onSubmit}>
      <span className="q-row q-row-sm">
        <label className="q-people-filter">
          <span className="q-people-facet-label">Assign employee</span>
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
      </span>
      <span className="q-meta-sm">
        Assigning also moves the employee to {departmentName ?? 'this position’s department'}.
      </span>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </form>
  );
}

export function PositionRemoveButton({ personId }: { personId: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  return (
    <span className="q-stack q-stack-xs">
      <button
        type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
        onClick={() => {
          setProblem(null);
          start(async () => {
            try {
              await amendMember({ personId, positionId: null });
              router.refresh();
            } catch (err) {
              setProblem(err instanceof Error ? err.message : 'That did not work');
            }
          });
        }}
      >
        Remove
      </button>
      {problem && <span className="q-note q-note-bad" role="alert">{problem}</span>}
    </span>
  );
}

export function PositionStatusButton({ id, status }: { id: string; status: OrgStatus }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function run() {
    setProblem(null);
    start(async () => {
      try {
        await setPositionStatus({ id, status: status === 'active' ? 'inactive' : 'active' });
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <div className="q-stack q-stack-xs">
      <button type="button" className="q-btn q-btn-ghost q-btn-sm q-start-btn" disabled={working} onClick={run}>
        {working ? 'Saving' : status === 'active' ? 'Deactivate position' : 'Activate position'}
      </button>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}
