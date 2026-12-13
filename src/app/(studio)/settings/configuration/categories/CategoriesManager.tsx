'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  createServiceCategory, removeServiceCategory, setServiceCategoryStatus, updateServiceCategory,
} from '@/weave/domains/actions';
import type { BusinessDomain, ServiceCategory } from '@/weave/domains/shape';

export function CategoriesManager({ categories, domainsList, canManage }: {
  categories: ServiceCategory[];
  domainsList: BusinessDomain[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [editingId, setEditingId] = useState('');
  const [working, start] = useTransition();

  const editing = categories.find((c) => c.id === editingId) ?? null;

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

  function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(() => createServiceCategory({
      domainId: String(form.get('domainId') ?? ''),
      name: String(form.get('name') ?? ''),
    }));
  }

  function onEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const name = String(new FormData(event.currentTarget).get('name') ?? '');
    run(async () => {
      await updateServiceCategory({ id: editing.id, name });
      setEditingId('');
    });
  }

  const grouped = domainsList
    .map((domain) => ({
      domain,
      items: categories.filter((c) => c.domainId === domain.id),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="q-stack q-stack-md">
      {grouped.length === 0 ? (
        <p className="q-dashboard-empty">No service categories yet</p>
      ) : (
        grouped.map(({ domain, items }) => (
          <section key={domain.id} className="q-card q-stack q-stack-sm" aria-label={`Service categories in ${domain.name}`}>
            <h2 className="q-reading">
              {domain.name}
              <span className="q-meta-sm"> · {items.length} {items.length === 1 ? 'category' : 'categories'}</span>
            </h2>
            <div className="q-dash-table-wrap">
              <table className="q-dash-table">
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col">Status</th>
                    {canManage && <th scope="col"><span className="q-sr">Change</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map((category) => (
                    <tr key={category.id}>
                      <td><strong>{category.name}</strong></td>
                      <td>
                        <span className={category.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
                          {category.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {canManage && (
                        <td>
                          <span className="q-row q-row-sm">
                            <button
                              type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                              onClick={() => setEditingId(editingId === category.id ? '' : category.id)}
                            >
                              Edit
                            </button>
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
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}

      {canManage && (
        <div className="q-stack q-stack-md">
          {editing && (
            <form
              key={editing.id} className="q-card q-stack q-stack-sm"
              onSubmit={onEdit} aria-label="Edit service category"
            >
              <h3 className="q-reading">Edit · {editing.name}</h3>
              <div className="q-field">
                <label className="q-label" htmlFor="category-edit-name">Category name</label>
                <input
                  className="q-input" id="category-edit-name" name="name" required disabled={working}
                  defaultValue={editing.name}
                />
              </div>
              <div className="q-row q-row-sm">
                <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
                  {working ? 'Saving' : 'Save category'}
                </button>
                <button
                  type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working}
                  onClick={() => setEditingId('')}
                >
                  Cancel edit
                </button>
              </div>
            </form>
          )}

          <form className="q-card q-stack q-stack-sm" onSubmit={onCreate} aria-label="Create service category">
            <h3 className="q-reading">New service category</h3>
            <p className="q-meta">
              A category belongs to one domain. Removal leaves packages classified by domain only.
            </p>
            <div className="q-people-form-grid">
              <div className="q-field">
                <label className="q-label" htmlFor="category-domain">Domain</label>
                <select
                  className="q-input" id="category-domain" name="domainId" required disabled={working}
                  defaultValue={domainsList[0]?.id ?? ''}
                >
                  {domainsList.map((domain) => (
                    <option key={domain.id} value={domain.id}>{domain.name}</option>
                  ))}
                </select>
              </div>
              <div className="q-field">
                <label className="q-label" htmlFor="category-name">Category name</label>
                <input
                  className="q-input" id="category-name" name="name" required disabled={working}
                  placeholder="e.g. Portrait Photography"
                />
              </div>
            </div>
            <div>
              <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working || domainsList.length === 0}>
                {working ? 'Saving' : 'Add category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}
