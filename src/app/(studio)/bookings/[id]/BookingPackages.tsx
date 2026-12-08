'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { PackageLines } from '@/components/PackageLines';
import { EditPackageSelection } from '@/components/EditPackageSelection';
import { saveBookingPackages } from '@/weave/bookings/packageActions';
import { beginPackageEdit, packageEditChanged, type BookingPackageEdit, type PackageChoice } from '@/weave/bookings/packageSelection';
import type { BookingBilling } from '@/weave/payments/shape';

export function BookingPackages({ bookingId, billing, catalogue }: {
  bookingId: string; billing: BookingBilling; catalogue: PackageChoice[];
}) {
  const [edit, setEdit] = useState<BookingPackageEdit | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, start] = useTransition();
  const locked = billing.invoices.some((invoice) => invoice.voidedAt === null);
  const lines = billing.packages;
  if (!billing.canEditPackages && !lines.length) return null;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || locked || saving || !packageEditChanged(edit, lines)) return;
    setProblem('');
    start(async () => {
      try {
        await saveBookingPackages(bookingId, edit);
        setEdit(null);
      } catch (failure) {
        setProblem(failure instanceof Error ? failure.message : 'Could not save booking packages.');
      }
    });
  }

  return (
    <section className="q-card q-stack q-stack-sm" aria-labelledby="booking-packages-heading">
      <div className="q-row q-row-between">
        <h2 className="q-section-title" id="booking-packages-heading">Packages</h2>
        {billing.canEditPackages && !locked && !edit && (catalogue.length > 0 || lines.length > 0) && (
          <button className="q-btn q-btn-secondary q-btn-sm" type="button"
            onClick={() => { setProblem(''); setEdit(beginPackageEdit(billing.packageRevision, lines)); }}>
            {lines.length ? 'Edit packages' : 'Add packages'}
          </button>
        )}
      </div>
      {edit ? (
        <form className="q-stack q-stack-sm" onSubmit={save}>
          <EditPackageSelection catalogue={catalogue} lines={lines} edit={edit} onChange={setEdit} disabled={saving || locked} />
          {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={saving || locked || !packageEditChanged(edit, lines)}>
              {saving ? 'Saving…' : 'Save packages'}
            </button>
            <button className="q-btn q-btn-ghost q-btn-sm" type="button" disabled={saving}
              onClick={() => { setProblem(''); setEdit(null); }}>Cancel</button>
          </div>
        </form>
      ) : lines.length ? <PackageLines lines={lines} /> : <p className="q-note">No packages selected.</p>}
      {billing.canEditPackages && locked && <p className="q-meta-sm">Package changes are available after the active invoice is voided.</p>}
    </section>
  );
}
