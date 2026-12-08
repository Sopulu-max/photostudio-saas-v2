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
      {problem && <p className="q-auth-problem" role="alert">{problem}</p>}
      <div className="q-row">
        <button type="submit" className="q-btn q-btn-primary" disabled={sending}>
          {sending ? 'Sending…' : 'Send booking request'}
        </button>
      </div>
    </form>
  );
}
