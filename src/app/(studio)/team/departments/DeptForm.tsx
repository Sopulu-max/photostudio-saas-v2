'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { createDepartment, updateDepartment } from '@/weave/team/actions';
import type { Department } from '@/weave/team/shape';

export function DeptForm({ initial, heads }: {
  initial: Department | null;
  heads: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '');
    const description = String(form.get('description') ?? '');
    const headPersonId = String(form.get('headPersonId') ?? '') || null;
    start(async () => {
      try {
        if (initial) {
          await updateDepartment({ id: initial.id, name, description, headPersonId });
          router.push(`/team/departments/${initial.id}`);
        } else {
          const { id } = await createDepartment({ name, description, headPersonId });
          router.push(`/team/departments/${id}`);
        }
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-md" onSubmit={onSubmit}>
      <section className="q-card q-stack q-stack-sm" aria-labelledby="dept-form-heading">
        <h2 id="dept-form-heading" className="q-reading">
          {initial ? 'Department details' : 'New department'}
        </h2>
        <div className="q-people-form-grid">
          <div className="q-field">
            <label className="q-label" htmlFor="dept-name">Department name</label>
            <input
              className="q-input" id="dept-name" name="name" autoFocus disabled={working}
              defaultValue={initial?.name ?? ''}
            />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="dept-head">Department head</label>
            <select
              className="q-input" id="dept-head" name="headPersonId" disabled={working}
              defaultValue={initial?.headPersonId ?? ''}
            >
              <option value="">No head assigned</option>
              {heads.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          </div>
          <div className="q-field q-people-form-wide">
            <label className="q-label" htmlFor="dept-desc">Description</label>
            <textarea
              className="q-input" id="dept-desc" name="description" rows={3} disabled={working}
              defaultValue={initial?.description ?? ''}
            />
          </div>
        </div>
      </section>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-row q-row-between">
        <span className="q-meta">{working ? 'Saving' : ''}</span>
        <button className="q-btn q-btn-primary" type="submit" disabled={working}>
          {working ? 'Saving' : initial ? 'Save department' : 'Create department'}
        </button>
      </div>
    </form>
  );
}
