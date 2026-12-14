'use client';

import Link from 'next/link';
import { useState, useTransition, type FormEvent } from 'react';
import { BookingIntakeFields } from '@/components/BookingIntakeFields';
import { PickPackage } from '@/components/PickPackage';
import { submitBookingForm } from '@/weave/bookings/forms';
import type { PublicBookingForm } from '@/weave/bookings/formShape';
import { adjustPackageQuantity, selectedPackageLines, type PackageChoice } from '@/weave/bookings/packageSelection';
import type { PackageQuantity } from '@/weave/bookings/shape';

export function PublicIntake({ form, catalogue }: { form: PublicBookingForm; catalogue: PackageChoice[] }) {
  const [requestToken, setRequestToken] = useState('');
  const [problem, setProblem] = useState('');
  const [sending, start] = useTransition();
  const [packages, setPackages] = useState<PackageQuantity[]>([]);
  const [domainIds, setDomainIds] = useState<string[]>([]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const value = (name: string) => String(values.get(name) ?? '');
    setProblem('');
    start(async () => {
      try {
        const { token } = await submitBookingForm({
          token: form.token, revisedAt: form.revisedAt, name: value('name'), email: value('email'),
          preferredDate: value('preferredDate'), details: value('details'),
          answers: Object.fromEntries(form.fields.map((field) => [field.id, value(field.id)])),
          packages,
          domainIds: form.domains.length > 0 ? domainIds : undefined,
        });
        setRequestToken(token);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not send the booking request.');
      }
    });
  }

  if (requestToken) return (
    <div className="q-bookform-confirmation q-stack q-stack-sm" role="status">
      <h2>Request sent</h2>
      <p className="q-note">The studio can reply on the request page. Save the link to check its status.</p>
      <Link href={`/r/${requestToken}`} className="q-btn q-btn-primary">View request</Link>
    </div>
  );

  return (
    <form className="q-stack q-stack-md" onSubmit={send}>
      <BookingIntakeFields design={form} />
      {form.askPackages && (
        <section className="q-stack q-stack-sm" aria-labelledby="public-booking-packages">
          <h2 className="q-reading" id="public-booking-packages">Packages</h2>
          <PickPackage catalogue={catalogue} selection={selectedPackageLines(packages, catalogue)} disabled={sending}
            onAdjust={(id, delta) => setPackages((current) => adjustPackageQuantity(current, id, delta))} />
        </section>
      )}
      {form.domains.length > 0 && (
        <section className="q-stack q-stack-sm" aria-labelledby="public-booking-domains">
          <h2 className="q-reading" id="public-booking-domains">Service</h2>
          <fieldset className="q-auth-field">
            <legend className="q-label">What is this booking for?</legend>
            <span className="q-row q-row-sm" role="group" aria-label="Service">
              {form.domains.map((domain) => (
                <label key={domain.id} className="q-text-body">
                  <input
                    type="checkbox" checked={domainIds.includes(domain.id)} disabled={sending}
                    onChange={(event) => setDomainIds((current) => event.target.checked
                      ? [...current, domain.id]
                      : current.filter((id) => id !== domain.id))}
                  />{' '}
                  {domain.name}
                </label>
              ))}
            </span>
            <span className="q-auth-hint">Choose one or both.</span>
          </fieldset>
        </section>
      )}
      {problem && <p className="q-auth-problem" role="alert">{problem}</p>}
      <div className="q-row">
        <button type="submit" className="q-btn q-btn-primary" disabled={sending}>
          {sending ? 'Sending…' : 'Send booking request'}
        </button>
      </div>
    </form>
  );
}
