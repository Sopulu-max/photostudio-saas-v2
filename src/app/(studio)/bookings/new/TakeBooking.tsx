'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import { InvoiceFields } from '@/components/InvoiceFields';
import { SuggestedText } from '@/components/SuggestedText';
import { createBooking } from '@/weave/bookings/actions';
import type { Mate } from '@/weave/crew/actions';
import type { ClientMatch } from '@/weave/clients/shape';
import { priceForInvoice } from '@/weave/payments/shape';
import { MAX_PACKAGE_QUANTITY, type PackageQuantity } from '@/weave/bookings/shape';
import { money } from '@/weave/store/shape';
import { PickClient } from './PickClient';
import { PickPackage, type PackageChoice } from './PickPackage';
import { PickCrew } from './PickCrew';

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
  catalogue, team, occasions, roles, day, today,
}: {
  catalogue: PackageChoice[];
  /** Who works here, so a booking can be staffed as it is written down. */
  team: Mate[];
  occasions: string[];
  roles: string[];
  /** A day already chosen, when the calendar sent somebody here. */
  day: string;
  today: string;
}) {
  const router = useRouter();
  const [existingClient, setExistingClient] = useState<ClientMatch | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [occasion, setOccasion] = useState('');
  const [occasionOn, setOccasionOn] = useState('');
  const [on, setOn] = useState(day);
  const [at, setAt] = useState('');
  const [packages, setPackages] = useState<PackageQuantity[]>([]);
  const [crew, setCrew] = useState<Mate[]>([]);
  const [wants, setWants] = useState('');
  const [withInvoice, setWithInvoice] = useState(false);
  const [withPayment, setWithPayment] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [creatingTeamMember, startCreatingTeamMember] = useTransition();
  const bookingKey = useRef<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  const packageLines = packages.flatMap((line) => {
    const pack = catalogue.find((item) => item.id === line.packageId);
    return pack ? [{
      packageId: pack.id, name: pack.name, unitMinor: pack.price, currency: pack.currency, quantity: line.quantity,
    }] : [];
  });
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
    setPackages((current) => {
      const line = current.find((item) => item.packageId === packageId);
      const quantity = (line?.quantity ?? 0) + delta;
      if (quantity > MAX_PACKAGE_QUANTITY) return current;
      if (quantity <= 0) return current.filter((item) => item.packageId !== packageId);
      if (!line) return [...current, { packageId, quantity }];
      return current.map((item) => item.packageId === packageId ? { ...item, quantity } : item);
    });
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
    /*
     * Said here as well as on the server, so the studio hears it in the same
     * breath as the press rather than after a round trip. The server is still
     * the gate; this is only the faster answer.
     */
    if (!clientEmail.trim()) {
      setProblem('A client needs an email address.');
      return;
    }
    if (!clientPhone.trim()) {
      setProblem('A client needs a phone number.');
      return;
    }
    setProblem(null);
    const billing = issueNow ? new FormData(event.currentTarget) : undefined;
    const bookingId = bookingKey.current ?? crypto.randomUUID();
    bookingKey.current = bookingId;
    start(async () => {
      try {
        const result = await createBooking({
          bookingId,
          billing,
          clientId: existingClient?.id ?? null,
          clientName,
          clientEmail: clientEmail || null,
          clientPhone: clientPhone || null,
          wants,
          occasion: occasion || null,
          occasionOn: occasionOn || null,
          on: on || null,
          at: at || null,
          packages,
          crew: crew.map(({ personId, role }) => ({ personId, role })),
        });
        if ('problem' in result) {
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
      {/*
        * `q-reading` rather than `q-section-title` for these two. The section
        * label and the field label were 0.68rem and 0.64rem of the same faint
        * mono, so "Client" sat at the same level as "Name" underneath it and
        * the form read as six fields in a row rather than two groups. An
        * inked, body-sized heading is the difference the stylesheet already
        * draws between a thing you read and a label on a value.
        */}
      <section className="q-stack">
        <h2 className="q-reading">Client</h2>

        <PickClient client={existingClient} disabled={working} onSelect={selectClient} />

        {!existingClient && (
          <label className="q-auth-field">
            <span className="q-label">Name</span>
            <input
              ref={nameInput} className="q-input" value={clientName} autoFocus required disabled={working}
              onChange={(e) => { setClientName(e.target.value); setProblem(null); }}
            />
          </label>
        )}

        <label className="q-auth-field">
          <span className="q-label">Email</span>
          <input
            className="q-input" type="email" value={clientEmail} required disabled={working}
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
      </section>


      {/*
        * WHEN IT HAPPENS. Columns on the booking, not a row in a table beside
        * it: a thing that happens is a property of the work. The cost is that
        * there is exactly one of them, so a wedding with an engagement shoot
        * besides is two bookings.
        *
        * Both optional. "Agreed, day to be settled" is the commonest state at
        * the moment a booking is taken, and a day with no hour agreed is
        * another.
        */}
      <section className="q-stack">
        <h2 className="q-reading">Date and time</h2>

        <label className="q-auth-field">
          <span className="q-label">Date</span>
          <input
            className="q-input" type="date" value={on} disabled={working}
            onChange={(e) => { setOn(e.target.value); setProblem(null); }}
          />
          <span className="q-auth-hint">
            When the shoot happens, not when it was booked.
          </span>
        </label>

        {/*
          * ONE TIME. There was a start and an end, carried over from
          * occasions, where the pair fed double-booking detection by
          * comparing spans. That went with crew, so an end informed nobody.
          */}
        <label className="q-auth-field">
          <span className="q-label">Time</span>
          <input
            className="q-input" type="time" value={at} disabled={working}
            onChange={(e) => { setAt(e.target.value); setProblem(null); }}
          />
        </label>
      </section>

      {/*
        * WHAT IT IS FOR, in the studio's own words.
        *
        * The suggestions supply common wording. The booking holds the text
        * entered in the field.
        *
        * Its day is kept apart from the day the studio works, because they
        * come apart: a pre-wedding session, a christening shot the day after.
        */}
      {/*
        * No heading: it would be the word "Occasion" sitting directly above a
        * field labelled "Occasion", which names the same thing twice.
        */}
      <section className="q-stack">
        <SuggestedText
          label="Occasion" placeholder="Search or enter an occasion" suggestions={occasions}
          value={occasion} disabled={working}
          onChange={(next) => { setOccasion(next); setProblem(null); }}
        />

        <label className="q-auth-field">
          <span className="q-label">Occasion date</span>
          <input
            className="q-input" type="date" value={occasionOn} disabled={working}
            onChange={(e) => { setOccasionOn(e.target.value); setProblem(null); }}
          />
          <span className="q-auth-hint">
            The day the occasion falls on. Not the day the studio works, which
            is above — they differ for a pre-wedding session.
          </span>
        </label>

        {/*
          * Notes sit with the occasion because both DESCRIBE the work. The
          * package and the team are choices made about it, and they come
          * after — which is also the order the booking reads back in on its
          * own page, so the same booking is not told two different ways by
          * the same app.
          */}
        <label className="q-auth-field">
          <span className="q-label">Notes</span>
          <textarea
            className="q-input" rows={3} value={wants} disabled={working}
            onChange={(e) => setWants(e.target.value)}
            placeholder="In the client's own words"
          />
        </label>

      </section>

      {/*
        * WHO IS ON IT. `weave.crew` is two ids — the booking and the person —
        * and nothing else, because it is an edge rather than a thing. What
        * somebody DOES is on the person, so it travels with them rather than
        * being said again on every booking.
        */}
      <section className="q-stack">
        <h2 className="q-reading">Team</h2>
        <PickCrew
          team={team}
          roles={roles}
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

      <section className="q-stack q-stack-sm" aria-labelledby="new-booking-packages">
        <h2 className="q-reading" id="new-booking-packages">Packages</h2>
        <PickPackage
          catalogue={catalogue}
          selection={packageLines}
          onAdjust={adjustPackage}
          disabled={working}
        />
        {catalogue.length > 0 && (
          <p className="q-note" aria-live="polite">
            {packages.length === 0 && 'No packages selected.'}
            {packages.length > 0 && price.source === 'packages' && `${money(price.totalMinor, price.currency)} package total`}
            {packages.length > 0 && price.source === 'quote' && price.pricedSubtotal > 0
              && `${money(price.pricedSubtotal, price.currency)} priced subtotal`}
          </p>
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
