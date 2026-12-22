'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setBookingClassification } from '@/weave/domains/actions';
import type { ServiceDomain, ServiceCategory } from '@/weave/domains/shape';
import { useBookingEdit } from './BookingEditGate';

/**
 * A booking's recorded classification.
 *
 * The header's single Edit booking action gates this card together with
 * the booking details. Cancel restores the recorded classification;
 * only Save classification writes it.
 */
export function BookingClassification({ bookingId, domainsList, categories, selectedDomainIds, serviceCategoryId }: {
  bookingId: string;
  domainsList: ServiceDomain[];
  categories: ServiceCategory[];
  selectedDomainIds: string[];
  serviceCategoryId: string | null;
}) {
  const router = useRouter();
  const { editing, endEditing } = useBookingEdit();
  const [draftDomainIds, setDraftDomainIds] = useState(selectedDomainIds);
  const [draftCategoryId, setDraftCategoryId] = useState(serviceCategoryId ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [editingFor, setEditingFor] = useState(bookingId);

  if (editing && editingFor !== bookingId) {
    setEditingFor(bookingId);
    setDraftDomainIds(selectedDomainIds);
    setDraftCategoryId(serviceCategoryId ?? '');
    setProblem(null);
  }

  const selectedDomains = domainsList.filter((domain) => selectedDomainIds.includes(domain.id));
  const selectedCategory = categories.find((category) => category.id === serviceCategoryId) ?? null;
  const byDomain = new Map<string, ServiceCategory[]>();
  for (const category of categories) {
    const list = byDomain.get(category.domainId) ?? [];
    list.push(category);
    byDomain.set(category.domainId, list);
  }

  function cancelEditing() {
    setDraftDomainIds(selectedDomainIds);
    setDraftCategoryId(serviceCategoryId ?? '');
    setProblem(null);
    endEditing();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    start(async () => {
      try {
        await setBookingClassification({
          bookingId,
          domainIds: draftDomainIds,
          serviceCategoryId: draftCategoryId || null,
        });
        endEditing();
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  if (!editing) {
    return (
      <section
        className="q-card q-stack q-stack-sm"
        aria-labelledby="booking-classification-heading"
      >
        <h2 id="booking-classification-heading" className="q-section-title">Service domains</h2>

        <dl className="q-booking-facts-grid">
          <div className="q-booking-facts-wide">
            <dt className="q-label">Domains</dt>
            <dd>
              {selectedDomains.length > 0 ? (
                <span className="q-booking-tags">
                  {selectedDomains.map((domain) => (
                    <span key={domain.id} className="q-booking-tag">
                      {domain.name}
                      {domain.status === 'inactive' ? ' · Inactive' : ''}
                    </span>
                  ))}
                </span>
              ) : 'No domains recorded'}
            </dd>
          </div>

          {categories.length > 0 && (
            <div className="q-booking-facts-wide">
              <dt className="q-label">Service category</dt>
              <dd>
                {selectedCategory ? (
                  <span className="q-booking-tag">
                    {selectedCategory.name}
                    {selectedCategory.status === 'inactive' ? ' · Inactive' : ''}
                  </span>
                ) : 'No service category'}
              </dd>
            </div>
          )}
        </dl>
      </section>
    );
  }

  return (
    <form
      className="q-card q-stack q-stack-sm" onSubmit={onSubmit}
      aria-labelledby="booking-classification-heading"
    >
      <div className="q-row q-row-between">
        <h2 id="booking-classification-heading" className="q-section-title">Service domains</h2>
        <span className="q-meta-sm">Editing</span>
      </div>
      <p className="q-meta">What this booking is for — one domain, both, or neither yet.</p>

      <fieldset className="q-field">
        <legend className="q-label">Domains</legend>
        <span className="q-row q-row-sm" role="group" aria-label="Service domains">
          {domainsList.map((domain) => (
            <label key={domain.id} className="q-meta">
              <input
                type="checkbox" checked={draftDomainIds.includes(domain.id)} disabled={working}
                onChange={(event) => {
                  setDraftDomainIds((current) => event.target.checked
                    ? [...current, domain.id]
                    : current.filter((id) => id !== domain.id));
                  setProblem(null);
                }}
              />{' '}
              {domain.name}
              {domain.status === 'inactive' ? ' (Inactive)' : ''}
            </label>
          ))}
        </span>
      </fieldset>

      {categories.length > 0 && (
        <div className="q-field">
          <label className="q-label" htmlFor="booking-category">Service category</label>
          <select
            className="q-input" id="booking-category" value={draftCategoryId} disabled={working}
            onChange={(event) => {
              const categoryId = event.target.value;
              setDraftCategoryId(categoryId);
              const category = categories.find((item) => item.id === categoryId);
              if (category) {
                setDraftDomainIds((current) => current.includes(category.domainId)
                  ? current
                  : [...current, category.domainId]);
              }
              setProblem(null);
            }}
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
          <span className="q-meta-sm">Choosing a category also sets its domain.</span>
        </div>
      )}

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      <div className="q-row q-row-between">
        <span className="q-meta">{working ? 'Saving' : ''}</span>
        <span className="q-row q-row-sm">
          <button
            type="button"
            className="q-btn q-btn-ghost q-btn-sm"
            onClick={cancelEditing}
            disabled={working}
          >
            Cancel
          </button>
          <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
            {working ? 'Saving' : 'Save classification'}
          </button>
        </span>
      </div>
    </form>
  );
}
