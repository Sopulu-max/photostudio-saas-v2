'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setPackageClassification } from '@/weave/domains/actions';
import type { BusinessDomain, ServiceCategory } from '@/weave/domains/shape';

export function Classification({ packageId, domainsList, categories, selectedDomainIds, serviceCategoryId }: {
  packageId: string;
  domainsList: BusinessDomain[];
  categories: ServiceCategory[];
  selectedDomainIds: string[];
  serviceCategoryId: string | null;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setSaid(null);
    const form = new FormData(event.currentTarget);
    start(async () => {
      try {
        await setPackageClassification({
          packageId,
          domainIds: form.getAll('domains').map(String),
          serviceCategoryId: String(form.get('serviceCategory') ?? '') || null,
        });
        setSaid('Saved');
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  const byDomain = new Map<string, ServiceCategory[]>();
  for (const category of categories) {
    const list = byDomain.get(category.domainId) ?? [];
    list.push(category);
    byDomain.set(category.domainId, list);
  }

  return (
    <form
      className="q-card q-stack q-stack-sm" onSubmit={onSubmit}
      aria-labelledby="package-classification-heading"
    >
      <h2 id="package-classification-heading" className="q-reading">Classification</h2>
      <p className="q-meta">Business domains and service category for this package.</p>

      {domainsList.length === 0 ? (
        <p className="q-meta">
          No domains configured.{' '}
          <Link href="/settings/configuration/domains">Open Business Domains</Link>
        </p>
      ) : (
        <>
          <fieldset className="q-field">
            <legend className="q-label">Domains</legend>
            <span className="q-row q-row-sm" role="group" aria-label="Business domains">
              {domainsList.map((domain) => (
                <label key={domain.id} className="q-meta">
                  <input
                    type="checkbox" name="domains" value={domain.id} disabled={working}
                    defaultChecked={selectedDomainIds.includes(domain.id)}
                  />{' '}
                  {domain.name}
                  {domain.status === 'inactive' ? ' (Inactive)' : ''}
                </label>
              ))}
            </span>
          </fieldset>

          <div className="q-field">
            <label className="q-label" htmlFor="package-category">Service category</label>
            <select
              className="q-input" id="package-category" name="serviceCategory" disabled={working}
              defaultValue={serviceCategoryId ?? ''}
            >
              <option value="">No service category</option>
              {domainsList.filter((d) => byDomain.has(d.id)).map((domain) => (
                <optgroup key={domain.id} label={domain.name}>
                  {byDomain.get(domain.id)!.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                      {category.status === 'inactive' ? ' (Inactive)' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <span className="q-meta-sm">A category stands in its domain by construction.</span>
          </div>
        </>
      )}

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      <div className="q-row q-row-between">
        <span className="q-meta">{said ?? (working ? 'Saving' : '')}</span>
        {domainsList.length > 0 && (
          <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
            {working ? 'Saving' : 'Save classification'}
          </button>
        )}
      </div>
    </form>
  );
}
