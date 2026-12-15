'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { amendClient } from '@/weave/clients/actions';
import type { Client } from '@/weave/clients/shape';

export function EditClient({ client }: { client: Client }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const form = new FormData(event.currentTarget);
    start(async () => {
      try {
        await amendClient({
          personId: client.id,
          name: String(form.get('name') ?? ''),
          email: String(form.get('email') ?? ''),
          phone: String(form.get('phone') ?? ''),
        });
        router.push(`/clients/${client.id}`);
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-card q-stack q-stack-sm" onSubmit={onSubmit} aria-labelledby="edit-client-heading">
      <h2 id="edit-client-heading" className="q-reading">Contact details</h2>
      <div className="q-field">
        <label className="q-label" htmlFor="client-name">Name</label>
        <input className="q-input" id="client-name" name="name" required defaultValue={client.name} disabled={working} />
      </div>
      <div className="q-field">
        <label className="q-label" htmlFor="client-email">Email</label>
        <input
          className="q-input" id="client-email" name="email" type="email"
          defaultValue={client.email ?? ''} disabled={working}
        />
      </div>
      <div className="q-field">
        <label className="q-label" htmlFor="client-phone">Phone</label>
        <input
          className="q-input" id="client-phone" name="phone" type="tel"
          defaultValue={client.phone ?? ''} disabled={working}
        />
      </div>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-row q-row-between">
        <span className="q-meta">{working ? 'Saving' : ''}</span>
        <button className="q-btn q-btn-primary" type="submit" disabled={working}>
          {working ? 'Saving' : 'Save'}
        </button>
      </div>
    </form>
  );
}
