'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  createLocation, setLocationStatus, setPrimaryLocation, updateLocation,
} from '@/weave/settings/actions';
import type { OrganizationLocation } from '@/weave/settings/shape';

const FIELDS: { name: string; label: string; wide?: boolean }[] = [
  { name: 'type', label: 'Location type' },
  { name: 'email', label: 'Contact email' },
  { name: 'phone', label: 'Contact phone' },
  { name: 'city', label: 'City' },
  { name: 'state', label: 'State' },
  { name: 'country', label: 'Country' },
  { name: 'address', label: 'Address', wide: true },
];

export function LocationsManager({ locations, canManage }: {
  locations: OrganizationLocation[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [working, start] = useTransition();

  const selected = locations.find((l) => l.id === selectedId) ?? null;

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

  function valuesOf(loc: OrganizationLocation | null): Record<string, string> {
    if (!loc) return {};
    return Object.fromEntries(
      FIELDS.map((f) => [f.name, String(loc[f.name as keyof OrganizationLocation] ?? '')]),
    );
  }

  const values = valuesOf(selected);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key: string) => String(form.get(key) ?? '');
    const input = {
      name: get('name'),
      type: get('type'),
      address: get('address'),
      city: get('city'),
      state: get('state'),
      country: get('country'),
      email: get('email'),
      phone: get('phone'),
      isPrimary: form.get('isPrimary') === 'on',
    };
    if (selected) {
      run(async () => {
        await updateLocation({ id: selected.id, ...input });
        setSelectedId('');
      });
    } else {
      run(() => createLocation(input));
    }
  }

  return (
    <div className="q-stack q-stack-md">
      {locations.length === 0 ? (
        <p className="q-dashboard-empty">No locations yet</p>
      ) : (
        <div className="q-dash-table-wrap">
          <table className="q-dash-table">
            <thead>
              <tr>
                <th scope="col">Location</th>
                <th scope="col">Type</th>
                <th scope="col">Address</th>
                <th scope="col">Status</th>
                {canManage && <th scope="col"><span className="q-sr">Change</span></th>}
              </tr>
            </thead>
            <tbody>
              {locations.map((loc) => (
                <tr key={loc.id}>
                  <td>
                    <strong>{loc.name}</strong>
                    {loc.isPrimary && loc.status === 'active' && <span className="q-meta-sm"> · Primary</span>}
                  </td>
                  <td>{loc.type ?? '—'}</td>
                  <td>
                    {[loc.address, loc.city, loc.state, loc.country].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td>
                    <span className={loc.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
                      {loc.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  {canManage && (
                    <td>
                      <span className="q-row q-row-sm">
                        <button
                          type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                          onClick={() => setSelectedId(selectedId === loc.id ? '' : loc.id)}
                        >
                          Edit
                        </button>
                        {!loc.isPrimary && loc.status === 'active' && (
                          <button
                            type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                            onClick={() => run(() => setPrimaryLocation(loc.id))}
                          >
                            Set primary
                          </button>
                        )}
                        <button
                          type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                          onClick={() => run(() => setLocationStatus({
                            id: loc.id, status: loc.status === 'active' ? 'inactive' : 'active',
                          }))}
                        >
                          {loc.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canManage && (
        <form
          key={selected?.id ?? 'new'}
          className="q-card q-stack q-stack-sm"
          onSubmit={onSubmit}
          aria-label={selected ? 'Edit location' : 'Create location'}
        >
          <h3 className="q-reading">{selected ? `Edit · ${selected.name}` : 'New location'}</h3>
          <div className="q-people-form-grid">
            <div className="q-field">
              <label className="q-label" htmlFor="loc-name">Location name</label>
              <input
                className="q-input" id="loc-name" name="name" required disabled={working}
                defaultValue={selected?.name ?? ''}
              />
            </div>
            {FIELDS.map((field) => (
              <div key={field.name} className={field.wide ? 'q-field q-people-form-wide' : 'q-field'}>
                <label className="q-label" htmlFor={`loc-${field.name}`}>{field.label}</label>
                <input
                  className="q-input" id={`loc-${field.name}`} name={field.name}
                  disabled={working} defaultValue={values[field.name] ?? ''}
                />
              </div>
            ))}
            <label className="q-meta q-people-form-wide">
              <input
                type="checkbox" name="isPrimary" disabled={working}
                defaultChecked={selected?.isPrimary ?? false}
              />{' '}
              Primary location
            </label>
          </div>
          {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
              {working ? 'Saving' : selected ? 'Save location' : 'Create location'}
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
    </div>
  );
}
