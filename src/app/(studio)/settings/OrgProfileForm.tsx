'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { updateOrganizationProfile } from '@/weave/settings/actions';
import type { Organization } from '@/weave/settings/shape';

export function OrgProfileForm({ organization }: { organization: Organization }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();

  const fields: { name: string; label: string; value: string | null; wide?: boolean; textarea?: boolean }[] = [
    { name: 'tradingName', label: 'Trading name', value: organization.tradingName },
    { name: 'legalName', label: 'Legal business name', value: organization.legalName },
    { name: 'organizationType', label: 'Organization type', value: organization.organizationType },
    { name: 'officialEmail', label: 'Official email', value: organization.officialEmail },
    { name: 'phone', label: 'Phone number', value: organization.phone },
    { name: 'website', label: 'Website', value: organization.website },
    { name: 'city', label: 'City', value: organization.city },
    { name: 'state', label: 'State', value: organization.state },
    { name: 'country', label: 'Country', value: organization.country },
    { name: 'registrationNumber', label: 'Registration number', value: organization.registrationNumber },
    { name: 'taxId', label: 'Tax identification number', value: organization.taxId },
    { name: 'description', label: 'Business description', value: organization.description, wide: true, textarea: true },
    { name: 'address', label: 'Business address', value: organization.address, wide: true, textarea: true },
  ];

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setSaid(null);
    const form = new FormData(event.currentTarget);
    const get = (key: string) => String(form.get(key) ?? '');
    start(async () => {
      try {
        await updateOrganizationProfile({
          name: get('name'),
          tradingName: get('tradingName'),
          legalName: get('legalName'),
          organizationType: get('organizationType'),
          description: get('description'),
          officialEmail: get('officialEmail'),
          phone: get('phone'),
          website: get('website'),
          address: get('address'),
          city: get('city'),
          state: get('state'),
          country: get('country'),
          registrationNumber: get('registrationNumber'),
          taxId: get('taxId'),
        });
        setSaid('Saved');
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-md" onSubmit={onSubmit}>
      <section className="q-card q-stack q-stack-sm" aria-labelledby="org-identity-heading">
        <h2 id="org-identity-heading" className="q-reading">Identity</h2>
        <div className="q-people-form-grid">
          <div className="q-field">
            <label className="q-label" htmlFor="org-name">Organization name</label>
            <input className="q-input" id="org-name" name="name" required defaultValue={organization.name} disabled={working} />
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="org-slug">Public address</label>
            <input
              className="q-input" id="org-slug" disabled readOnly
              value={organization.slug ? `/${organization.slug}` : 'Not set'}
            />
            <span className="q-meta-sm">The public storefront and invoice address. Changes with renaming only by request.</span>
          </div>
          {fields.map((field) => (
            <div key={field.name} className={field.wide ? 'q-field q-people-form-wide' : 'q-field'}>
              <label className="q-label" htmlFor={`org-${field.name}`}>{field.label}</label>
              {field.textarea ? (
                <textarea
                  className="q-input" id={`org-${field.name}`} name={field.name} rows={3}
                  defaultValue={field.value ?? ''} disabled={working}
                />
              ) : (
                <input
                  className="q-input" id={`org-${field.name}`} name={field.name}
                  defaultValue={field.value ?? ''} disabled={working}
                />
              )}
            </div>
          ))}
        </div>
      </section>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-row q-row-between">
        <span className="q-meta">{said ?? (working ? 'Saving' : '')}</span>
        <button className="q-btn q-btn-primary" type="submit" disabled={working}>
          {working ? 'Saving' : 'Save profile'}
        </button>
      </div>
    </form>
  );
}
