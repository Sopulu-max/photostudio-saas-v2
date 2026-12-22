'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { BookingIntakeFields } from '@/components/BookingIntakeFields';
import { PickPackage } from '@/components/PickPackage';
import { InvoiceFields } from '@/components/InvoiceFields';
import { BookingOccasionFields, blankOccasion, writtenOccasions } from '@/components/BookingOccasionFields';
import { createBooking } from '@/weave/bookings/actions';
import type { Mate } from '@/weave/crew/actions';
import type { ClientMatch } from '@/weave/clients/shape';
import { priceForInvoice } from '@/weave/payments/shape';
import type { PackageQuantity } from '@/weave/bookings/shape';
import { adjustPackageQuantity, selectedPackageLines, type PackageChoice } from '@/weave/bookings/packageSelection';
import { MAX_BOOKING_FORM_ANSWER, selectedBookingForm, type StaffBookingForm } from '@/weave/bookings/formShape';
import type { ServiceDomain } from '@/weave/domains/shape';
import { money } from '@/weave/store/shape';
import { PickClient } from './PickClient';
import { PickCrew } from './PickCrew';
import { BookingFormSelect } from '../BookingFormSelect';

function draftFrom(form: StaffBookingForm, data: FormData) {
  const value = (name: string) => String(data.get(name) ?? '');
  return {
    preferredDate: value('preferredDate'),
    details: value('details'),
    answers: Object.fromEntries(form.fields.map(({ id }) => [id, value(id)])),
  };
}

/**
 * Taking a booking.
 *
 * A page of its own, because this was a row of four inputs that unfolded in
 * place on whatever screen the button happened to sit on — cramped, and it
 * rearranged the page around it every time it opened.
 *
 * Fields stacked and full width, in the same shape as the form a client fills
 * in at the studio's public address. The two are the same act arriving by
 * different doors, and there is no reason they should look like different
 * software.
 *
 * It ends on the booking it made rather than back where it started: the thing
 * somebody wants after writing a booking down is the booking.
 */
export function TakeBooking({
  catalogue, team, occasions, day, today, forms, defaultFormId, domainsList,
}: {
  forms: StaffBookingForm[];
  defaultFormId: string | null;
  catalogue: PackageChoice[];
  /** Who works here, so a booking can be staffed as it is written down. */
  team: Mate[];
  occasions: string[];
  /** A day already chosen, when the calendar sent somebody here. */
  day: string;
  today: string;
  /** Service domains as configured in Settings. Only active ones are offered. */
  domainsList: ServiceDomain[];
}) {
  const router = useRouter();
  const [formOverride, setFormOverride] = useState<string | null>(null);
  const activeForm = selectedBookingForm(forms, formOverride ?? defaultFormId);
  const [formDrafts, setFormDrafts] = useState<Record<string, ReturnType<typeof draftFrom>>>({});
  const [setupOverride, setSetupOverride] = useState<boolean | null>(null);
  const setupOpen = setupOverride ?? (Boolean(activeForm?.isStandard) || Boolean(day));
  const [existingClient, setExistingClient] = useState<ClientMatch | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [occasionRows, setOccasionRows] = useState([blankOccasion()]);
  const [on, setOn] = useState(day);
  const [at, setAt] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [outfits, setOutfits] = useState('');
  const [picturesTotal, setPicturesTotal] = useState('');
  const [packages, setPackages] = useState<PackageQuantity[]>([]);
  const [crew, setCrew] = useState<Mate[]>([]);
  /*
   * Which domains this booking is for — said at intake, one or both or
   * none. Starts from the chosen form's binding and stays editable: the
   * binding is what the form offers, this is the booking's own answer.
   */
  const activeDomains = domainsList.filter((d) => d.status === 'active');
  const [domainIds, setDomainIds] = useState<string[]>(
    () => (activeForm?.domainIds ?? []).filter((id) => activeDomains.some((d) => d.id === id)),
  );
  const [classifiedFor, setClassifiedFor] = useState(activeForm?.id ?? '');
  if (activeForm && activeForm.id !== classifiedFor) {
    setClassifiedFor(activeForm.id);
    setDomainIds(activeForm.domainIds.filter((id) => activeDomains.some((d) => d.id === id)));
  }
  const [withInvoice, setWithInvoice] = useState(false);
  const [withPayment, setWithPayment] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [creatingTeamMember, startCreatingTeamMember] = useTransition();
  const bookingKey = useRef<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  if (!activeForm) {
    return <p className="q-note q-note-bad" role="alert">Booking forms unavailable.</p>;
  }

  const pickedPackages = activeForm.askPackages ? packages : [];
  const packageLines = selectedPackageLines(pickedPackages, catalogue);
  const price = priceForInvoice(packageLines);
  const issueNow = withInvoice && price.source !== 'unavailable';

  const selectClient = (client: ClientMatch | null) => {
    if (!client && !existingClient) {
      nameInput.current?.focus();
      return;
    }
    setExistingClient(client);
    setClientName(client?.name ?? '');
    setClientEmail(client?.email ?? '');
    setClientPhone(client?.phone ?? '');
    setProblem(null);
  };

  const adjustPackage = (packageId: string, delta: -1 | 1) => {
    setPackages((current) => adjustPackageQuantity(current, packageId, delta));
    setWithPayment(false);
    setProblem(null);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working || creatingTeamMember) return;
    if (!clientName.trim()) {
      setProblem('A booking needs somebody it is for.');
      return;
    }
    if (!clientPhone.trim()) {
      setProblem('A client needs a phone number.');
      return;
    }
    if (outfits.trim() && !/^\d+$/.test(outfits.trim())) {
      setProblem('Enter a whole number of outfits.');
      return;
    }
    if (picturesTotal.trim() && !/^\d+$/.test(picturesTotal.trim())) {
      setProblem('Enter a whole total number of pictures.');
      return;
    }
    setProblem(null);
    const fields = new FormData(event.currentTarget);
    const billing = issueNow ? fields : undefined;
    const form = { id: activeForm.id, revisedAt: activeForm.revisedAt, ...draftFrom(activeForm, fields) };
    const bookingId = bookingKey.current ?? crypto.randomUUID();
    bookingKey.current = bookingId;
    start(async () => {
      try {
        const result = await createBooking({
          bookingId,
          billing,
          form,
          clientId: existingClient?.id ?? null,
          clientName,
          clientEmail: clientEmail || null,
          clientPhone: clientPhone || null,
          occasions: writtenOccasions(occasionRows),
          on: on || null,
          at: at || null,
          deliveryDate: deliveryDate || null,
          outfits: outfits.trim() ? Number(outfits) : null,
          picturesTotal: picturesTotal.trim() ? Number(picturesTotal) : null,
          packages: pickedPackages,
          crew: crew.map(({ personId }) => ({ personId })),
          domainIds,
          /* No category is asked at intake for now — the booking's
           * classification card can set one later. Sent explicitly so a
           * form binding cannot smuggle one in unseen. */
          serviceCategoryId: null,
        });
        if ('problem' in result) {
          if (issueNow) setSetupOverride(true);
          if (result.problem.includes('must match the package price')) {
            router.refresh();
            setWithPayment(false);
            setProblem('Package pricing changed. Review the new price and any payment before saving.');
          } else {
            setProblem(result.problem);
          }
          return;
        }
        router.push(`/bookings/${result.id}${billing ? '#booking-payments' : ''}`);
      } catch {
        setProblem('Could not confirm the booking was saved. Try again.');
      }
    });
  };

  return (
    <form className="q-stack q-stack-lg" onSubmit={submit}>
      <header className="q-new-booking-heading">
        <h1 className="q-page-title">New booking</h1>
        <BookingFormSelect label="Booking form" forms={forms} value={activeForm.id} disabled={working}
          onChange={(event) => {
            const owner = event.currentTarget.form;
            if (owner) {
              const draft = draftFrom(activeForm, new FormData(owner));
              setFormDrafts((current) => ({ ...current, [activeForm.id]: draft }));
            }
            setFormOverride(event.currentTarget.value);
            if (selectedBookingForm(forms, event.currentTarget.value)?.askPackages !== activeForm.askPackages) {
              setWithPayment(false);
            }
            setProblem(null);
          }} />
      </header>

      {activeDomains.length > 0 && (
        <section className="q-stack q-stack-sm" aria-labelledby="new-booking-domains">
          <h2 className="q-reading" id="new-booking-domains">Service domains</h2>
          <p className="q-meta">What this booking is for — one domain, both, or neither yet.</p>
          <fieldset className="q-auth-field">
            <legend className="q-label">Domains</legend>
            <span className="q-row q-row-sm" role="group" aria-label="Service domains for this booking">
              {activeDomains.map((domain) => (
                <label key={domain.id} className="q-meta">
                  <input
                    type="checkbox" checked={domainIds.includes(domain.id)} disabled={working}
                    onChange={(event) => {
                      setDomainIds((current) => event.target.checked
                        ? [...current, domain.id]
                        : current.filter((id) => id !== domain.id));
                      setProblem(null);
                    }}
                  />{' '}
                  {domain.name}
                </label>
              ))}
            </span>
          </fieldset>
        </section>
      )}

      <section className="q-stack" aria-label="Booking information">
        {activeForm.introduction && <p className="q-meta q-new-booking-introduction">{activeForm.introduction}</p>}
        <BookingIntakeFields design={activeForm} disabled={working} includeDetails={false}
          draftKey={activeForm.id} draft={formDrafts[activeForm.id]} clientFields={<>
            <PickClient client={existingClient} disabled={working} onSelect={selectClient} />
            {!existingClient && (
              <label className="q-auth-field">
                <span className="q-label">Name</span>
                <input
                  ref={nameInput} className="q-input" value={clientName} required disabled={working}
                  onChange={(e) => { setClientName(e.target.value); setProblem(null); }}
                />
              </label>
            )}
            <label className="q-auth-field">
              <span className="q-label">Email</span>
              <input
                className="q-input" type="email" value={clientEmail} disabled={working}
                readOnly={Boolean(existingClient?.email)}
                onChange={(e) => { setClientEmail(e.target.value); setProblem(null); }}
              />
            </label>
            <label className="q-auth-field">
              <span className="q-label">Phone</span>
              <input
                className="q-input" type="tel" value={clientPhone} required disabled={working}
                readOnly={Boolean(existingClient?.phone)}
                onChange={(e) => { setClientPhone(e.target.value); setProblem(null); }}
              />
            </label>
          </>} />
      </section>

      {activeForm.askPackages && (
        <section className="q-stack q-stack-sm" aria-labelledby="new-booking-packages">
          <h2 className="q-reading" id="new-booking-packages">Packages</h2>
          <PickPackage catalogue={catalogue} selection={packageLines} onAdjust={adjustPackage} disabled={working} showCatalogueLink />
          {price.source === 'packages' && <p className="q-note" aria-live="polite">{money(price.totalMinor, price.currency)} package total</p>}
          {price.source === 'quote' && price.pricedSubtotal > 0 && (
            <p className="q-note" aria-live="polite">{money(price.pricedSubtotal, price.currency)} priced subtotal</p>
          )}
        </section>
      )}

      <details className="q-new-booking-setup" open={setupOpen}
        onToggle={(event) => {
          if (event.currentTarget.open !== setupOpen) setSetupOverride(event.currentTarget.open);
        }}
        onInvalidCapture={(event) => {
          if (!event.currentTarget.open) {
            event.currentTarget.open = true;
            setSetupOverride(true);
          }
        }}>
        <summary className="q-reading">Booking setup</summary>
        <div className="q-stack q-stack-lg">
          <section className="q-stack">
            <h2 className="q-reading">Schedule</h2>

            <label className="q-auth-field">
              <span className="q-label">Scheduled date</span>
              <input
                className="q-input" type="date" value={on} disabled={working}
                onChange={(e) => { setOn(e.target.value); setProblem(null); }}
              />
              <span className="q-auth-hint">
                Confirmed date of the shoot.
              </span>
            </label>

            <label className="q-auth-field">
              <span className="q-label">Time</span>
              <input
                className="q-input" type="time" value={at} disabled={working}
                onChange={(e) => { setAt(e.target.value); setProblem(null); }}
              />
            </label>

            <label className="q-auth-field">
              <span className="q-label">Delivery date</span>
              <input
                className="q-input" type="date" value={deliveryDate} disabled={working}
                onChange={(e) => { setDeliveryDate(e.target.value); setProblem(null); }}
              />
              <span className="q-auth-hint">
                The date the studio promises to deliver this job. Optional — it can
                be set on the booking later.
              </span>
            </label>
          </section>

          <section className="q-stack">
            <BookingOccasionFields
              value={occasionRows} suggestions={occasions} disabled={working}
              hint="The day the occasion falls on. Not the day the studio works, which is above — they differ for a pre-wedding session."
              onChange={(next) => { setOccasionRows(next); setProblem(null); }}
            />

            <label className="q-auth-field">
              <span className="q-label">Number of outfits</span>
              <input
                className="q-input" type="number" min="0" step="1" inputMode="numeric"
                value={outfits} disabled={working} placeholder="Not recorded"
                onChange={(e) => { setOutfits(e.target.value); setProblem(null); }}
              />
            </label>

            <label className="q-auth-field">
              <span className="q-label">Total number of pictures</span>
              <input
                className="q-input" type="number" min="0" step="1" inputMode="numeric"
                value={picturesTotal} disabled={working} placeholder="Not recorded"
                onChange={(e) => { setPicturesTotal(e.target.value); setProblem(null); }}
              />
            </label>

            {activeForm.askDetails && (
              <label className="q-auth-field" key={activeForm.id}>
                <span className="q-label">Notes</span>
                <textarea
                  className="q-input"
                  name="details"
                  rows={3}
                  maxLength={MAX_BOOKING_FORM_ANSWER}
                  defaultValue={formDrafts[activeForm.id]?.details}
                  disabled={working}
                />
              </label>
            )}
          </section>

          <section className="q-stack">
            <h2 className="q-reading">Team</h2>
            <PickCrew
              team={team}
              
              staffing={crew}
              onChange={(next) => { setProblem(null); setCrew(next); }}
              disabled={working || creatingTeamMember}
              start={startCreatingTeamMember}
            />
            {team.length > 0 && crew.length === 0 && (
              <span className="q-auth-hint">
                Nobody on it. A booking may be written down before it is staffed.
              </span>
            )}
          </section>

          <section className="q-card q-stack q-stack-sm" aria-labelledby="new-booking-payments">
            <h2 className="q-reading" id="new-booking-payments">Payments</h2>
            {price.source === 'unavailable' ? (
              <p className="q-note">{price.problem}</p>
            ) : (
              <label className="q-row q-row-sm">
                <input type="checkbox" checked={withInvoice} disabled={working}
                  onChange={(event) => {
                    setWithInvoice(event.target.checked);
                    if (!event.target.checked) setWithPayment(false);
                    setProblem(null);
                  }} />
                <span className="q-text-body">Issue invoice</span>
              </label>
            )}
            {issueNow && (
              <InvoiceFields price={price} packageLines={packageLines} disabled={working}
                payment={{ today, enabled: withPayment, onChange: (enabled) => { setWithPayment(enabled); setProblem(null); } }} />
            )}
          </section>
        </div>
      </details>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-row q-row-sm">
        <button className="q-btn q-btn-primary" type="submit" disabled={working || creatingTeamMember}>
          {working ? 'Saving booking' : issueNow ? 'Save booking and issue invoice' : 'Start booking'}
        </button>
        <Link className="q-btn q-btn-ghost" href="/bookings">Cancel</Link>
      </div>
    </form>
  );
}
