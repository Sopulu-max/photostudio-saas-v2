'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  createCapability, setCapabilityStatus, updateCapability,
} from '@/weave/domains/actions';
import type { BusinessCapability, BusinessDomain } from '@/weave/domains/shape';

export function CapabilitiesManager({ capabilitiesList, domainsList, canManage }: {
  capabilitiesList: BusinessCapability[];
  domainsList: BusinessDomain[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [working, start] = useTransition();

  const selected = capabilitiesList.find((c) => c.id === selectedId) ?? null;

  function run(fn: () => Promise<unknown>) {
    setProblem(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: String(form.get('name') ?? ''),
      domainId: String(form.get('domainId') ?? ''),
    };
    if (selected) {
      run(async () => {
        await updateCapability({ id: selected.id, ...input });
        setSelectedId('');
      });
    } else {
      run(() => createCapability(input));
    }
  }

  return (
    <div className="q-stack q-stack-md">
      {capabilitiesList.length === 0 ? (
        <p className="q-dashboard-empty">No capabilities yet</p>
      ) : (
        <section className="q-card q-stack q-stack-sm" aria-labelledby="capabilities-list-heading">
          <h2 id="capabilities-list-heading" className="q-reading">Capabilities</h2>
          <div className="q-dash-table-wrap">
            <table className="q-dash-table">
              <thead>
                <tr>
                  <th scope="col">Capability</th>
                  <th scope="col">Domain</th>
                  <th scope="col">Status</th>
                  {canManage && <th scope="col"><span className="q-sr">Change</span></th>}
                </tr>
              </thead>
              <tbody>
                {capabilitiesList.map((capability) => (
                  <tr key={capability.id}>
                    <td><strong>{capability.name}</strong></td>
                    <td>{capability.domainName ?? '—'}</td>
                    <td>
                      <span className={capability.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
                        {capability.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canManage && (
                      <td>
                        <span className="q-row q-row-sm">
                          <button
                            type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                            onClick={() => setSelectedId(selectedId === capability.id ? '' : capability.id)}
                          >
                            Edit
                          </button>
                          <button
                            type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                            onClick={() => run(() => setCapabilityStatus({
                              id: capability.id, status: capability.status === 'active' ? 'inactive' : 'active',
                            }))}
                          >
                            {capability.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {canManage && (
        <form
          key={selected?.id ?? 'new-capability'}
          className="q-card q-stack q-stack-sm"
          onSubmit={onSubmit}
          aria-label={selected ? 'Edit capability' : 'Create capability'}
        >
          <h3 className="q-reading">{selected ? `Edit · ${selected.name}` : 'New capability'}</h3>
          <div className="q-people-form-grid">
            <div className="q-field">
              <label className="q-label" htmlFor="capability-name">Capability name</label>
              <input
                className="q-input" id="capability-name" name="name" required disabled={working}
                defaultValue={selected?.name ?? ''} placeholder="e.g. Drone filming"
              />
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="capability-domain">Domain</label>
              <select
                className="q-input" id="capability-domain" name="domainId" disabled={working}
                defaultValue={selected?.domainId ?? ''}
              >
                <option value="">No domain</option>
                {domainsList.map((domain) => (
                  <option key={domain.id} value={domain.id}>{domain.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
              {working ? 'Saving' : selected ? 'Save capability' : 'Add capability'}
            </button>
            {selected && (
              <button
                type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working}
                onClick={() => setSelectedId('')}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      )}

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}
