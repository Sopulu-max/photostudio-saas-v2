'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  createDomain, createServiceCategory, removeServiceCategory, setDomainStatus,
  setServiceCategoryStatus, updateDomain,
} from '@/weave/domains/actions';
import type {
  BusinessCapability, ServiceDomain, DomainReadings, ServiceCategory,
} from '@/weave/domains/shape';

export function DomainsManager({ domainsList, categories, capabilitiesList, readings, suggestions, canManage }: {
  domainsList: ServiceDomain[];
  categories: ServiceCategory[];
  capabilitiesList: BusinessCapability[];
  readings: DomainReadings;
  suggestions: string[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [working, start] = useTransition();

  const selected = domainsList.find((d) => d.id === selectedId) ?? null;
  const selectedCategories = selected
    ? categories.filter((c) => c.domainId === selected.id)
    : [];
  const selectedCapabilities = selected
    ? capabilitiesList.filter((c) => c.domainId === selected.id && c.status === 'active')
    : [];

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

  function onSubmitDomain(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: String(form.get('name') ?? ''),
      description: String(form.get('description') ?? ''),
    };
    if (selected) {
      run(async () => {
        await updateDomain({ id: selected.id, ...input });
        setSelectedId('');
      });
    } else {
      run(async () => {
        const created = await createDomain(input);
        setSelectedId(created.id);
      });
    }
  }

  function onSubmitCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const name = String(new FormData(event.currentTarget).get('name') ?? '');
    run(() => createServiceCategory({ domainId: selected.id, name }));
  }

  return (
    <div className="q-stack q-stack-md">
      <dl className="q-dash-readings" aria-label="Service domains">
        <div className="q-dash-reading">
          <dt>Active service domains</dt>
          <dd>{readings.activeDomains}</dd>
          <small>Of {readings.totalDomains} configured</small>
        </div>
        <div className="q-dash-reading">
          <dt>Service categories</dt>
          <dd>{readings.activeCategories}</dd>
          <small>Across active domains</small>
        </div>
        <div className="q-dash-reading">
          <dt>Packages classified</dt>
          <dd>{readings.packagesClassified} of {readings.packagesTotal}</dd>
          <small>By at least one domain</small>
        </div>
        <div className="q-dash-reading">
          <dt>Capabilities</dt>
          <dd>{readings.capabilities}</dd>
          <small>Named abilities offered</small>
        </div>
      </dl>

      {canManage && suggestions.length > 0 && (
        <section className="q-card q-stack q-stack-sm" aria-labelledby="domain-suggestions-heading">
          <h2 id="domain-suggestions-heading" className="q-reading">Suggested service domains</h2>
          <p className="q-meta">One click adds a domain. A custom domain needs no suggestion.</p>
          <div className="q-row q-row-sm">
            {suggestions.map((name) => (
              <button
                key={name} type="button" className="q-btn q-btn-secondary q-btn-xs" disabled={working}
                onClick={() => run(async () => {
                  const created = await createDomain({ name });
                  setSelectedId(created.id);
                })}
              >
                + {name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="q-card q-stack q-stack-sm" aria-labelledby="domains-list-heading">
        <h2 id="domains-list-heading" className="q-reading">Service domains</h2>
        <p className="q-meta">
          Service domains classify packages and products. Activation changes no permission and switches on no module.
        </p>
        {domainsList.length === 0 ? (
          <p className="q-dashboard-empty">No domains yet</p>
        ) : (
          <div className="q-dash-table-wrap">
            <table className="q-dash-table">
              <thead>
                <tr>
                  <th scope="col">Domain</th>
                  <th scope="col">Categories</th>
                  <th scope="col">Packages</th>
                  <th scope="col">Products</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="q-sr">Change</span></th>
                </tr>
              </thead>
              <tbody>
                {domainsList.map((domain) => (
                  <tr key={domain.id}>
                    <td>
                      <strong>{domain.name}</strong>
                      {domain.description && <span className="q-meta-sm"> · {domain.description}</span>}
                    </td>
                    <td>{domain.categoryCount}</td>
                    <td>{domain.packageCount}</td>
                    <td>{domain.productCount}</td>
                    <td>
                      <span className={domain.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
                        {domain.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <span className="q-row q-row-sm">
                        <button
                          type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                          aria-current={selectedId === domain.id ? 'true' : undefined}
                          onClick={() => setSelectedId(selectedId === domain.id ? '' : domain.id)}
                        >
                          View
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                              onClick={() => setSelectedId(domain.id)}
                            >
                              Edit
                            </button>
                            <button
                              type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                              onClick={() => run(() => setDomainStatus({
                                id: domain.id, status: domain.status === 'active' ? 'inactive' : 'active',
                              }))}
                            >
                              {domain.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected ? (
        <section className="q-card q-stack q-stack-sm" aria-labelledby="domain-detail-heading">
          <div className="q-row q-row-between">
            <h2 id="domain-detail-heading" className="q-reading">{selected.name}</h2>
            <span className={selected.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
              {selected.status === 'active' ? 'Active' : 'Inactive'}
            </span>
          </div>
          <p className="q-meta">{selected.description ?? 'No description'}</p>

          <div className="q-people-form-grid">
            <div>
              <h3 className="q-label">Service categories</h3>
              {selectedCategories.length === 0 ? (
                <p className="q-meta">No service categories in this domain</p>
              ) : (
                <ul className="q-dash-client-list">
                  {selectedCategories.map((category) => (
                    <li key={category.id} className="q-dash-client-row">
                      <span className="q-dash-client-meta">
                        <strong>{category.name}</strong>
                        <span>{category.status === 'active' ? 'Active' : 'Inactive'}</span>
                      </span>
                      {canManage && (
                        <span className="q-row q-row-sm">
                          <button
                            type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                            onClick={() => run(() => setServiceCategoryStatus({
                              id: category.id, status: category.status === 'active' ? 'inactive' : 'active',
                            }))}
                          >
                            {category.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                            onClick={() => run(() => removeServiceCategory({ id: category.id }))}
                          >
                            Remove
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canManage && (
                <form className="q-row q-row-sm" onSubmit={onSubmitCategory}>
                  <input
                    className="q-input q-input-sm" name="name" required disabled={working}
                    aria-label={`New service category in ${selected.name}`}
                    placeholder="New category name"
                  />
                  <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
                    Add category
                  </button>
                </form>
              )}
            </div>

            <div>
              <h3 className="q-label">Capabilities</h3>
              {selectedCapabilities.length === 0 ? (
                <p className="q-meta">No active capabilities in this domain</p>
              ) : (
                <ul className="q-dash-client-list">
                  {selectedCapabilities.map((capability) => (
                    <li key={capability.id} className="q-dash-client-row">
                      <span className="q-dash-client-meta"><strong>{capability.name}</strong></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ) : (
        domainsList.length > 0 && <p className="q-meta">No domain selected</p>
      )}

      {canManage && (
        <form
          key={selected?.id ?? 'new-domain'}
          className="q-card q-stack q-stack-sm"
          onSubmit={onSubmitDomain}
          aria-label={selected ? 'Edit domain' : 'Create domain'}
        >
          <h3 className="q-reading">{selected ? `Edit · ${selected.name}` : 'New domain'}</h3>
          <div className="q-people-form-grid">
            <div className="q-field">
              <label className="q-label" htmlFor="domain-name">Domain name</label>
              <input
                className="q-input" id="domain-name" name="name" required disabled={working}
                defaultValue={selected?.name ?? ''} placeholder="e.g. Graphic Design"
              />
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="domain-description">Description</label>
              <input
                className="q-input" id="domain-description" name="description" disabled={working}
                defaultValue={selected?.description ?? ''} placeholder="What this area covers"
              />
            </div>
          </div>
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
              {working ? 'Saving' : selected ? 'Save domain' : 'Create domain'}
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
