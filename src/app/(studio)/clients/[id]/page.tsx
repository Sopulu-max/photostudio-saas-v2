import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { InvoiceReceipts } from '@/components/InvoiceReceipts';
import { AvatarControls } from '@/components/AvatarControls';
import { PersonAvatar } from '@/components/PersonAvatar';
import { whoIsAsking } from '@/weave/studio';
import { readClient, workFor } from '@/weave/clients/actions';
import { sayClient } from '@/weave/clients/shape';
import { money } from '@/weave/store/shape';
import { sayStage, sayWhen } from '@/weave/bookings/shape';
import { clientInvoices } from '@/weave/payments/queries';
import { invoiceBalance } from '@/weave/payments/shape';
import { avatarUrls } from '@/weave/people/avatarStorage';

export const dynamic = 'force-dynamic';

/** A date as the studio reads one. */
function on(date: string): string {
  return new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

const dayHeading = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
});

function countWord(n: number): string {
  return `${n} ${n === 1 ? 'booking' : 'bookings'}`;
}

type ClientBooking = Awaited<ReturnType<typeof workFor>>[number];

function BookingRow({ booking, earlier = false }: { booking: ClientBooking; earlier?: boolean }) {
  const time = booking.at?.slice(0, 5);
  return (
    <Link
      className={`q-profile-work-row${earlier ? ' q-profile-work-row-earlier' : ''} q-plain-link`}
      href={`/bookings/${booking.id}`}
    >
      {earlier ? (
        <time className="q-profile-work-time" dateTime={booking.on ?? undefined}>
          {booking.on ? on(booking.on) : ''}
        </time>
      ) : (
        <time
          className="q-profile-work-time"
          data-empty={time ? undefined : true}
          dateTime={booking.on && time ? `${booking.on}T${time}` : booking.on ?? undefined}
        >
          {time ?? 'No time set'}
        </time>
      )}
      <span className="q-profile-work-main">
        <strong>{booking.occasion ?? booking.wants ?? 'No occasion given'}</strong>
        <span>{earlier ? (time ?? 'No time set') : sayWhen(booking.on, booking.at)}</span>
      </span>
      {/*
        * Whose move it is, derived from the timestamps rather than read off
        * a status column. Agreed work carries its stage tag instead, as
        * every other booking row does.
        */}
      {booking.standing !== 'agreed' ? (
        <span className={booking.standing === 'declined' ? 'q-answer q-answer-no' : 'q-answer'}>
          {booking.standing === 'declined' ? 'Declined' : 'Awaiting an answer'}
        </span>
      ) : (
        <span className="q-cal-status" data-status={booking.stage}>
          {sayStage(booking.stage)}
        </span>
      )}
      <ArrowUpRight size={15} aria-hidden="true" />
    </Link>
  );
}

/**
 * One client.
 *
 * Their work, and nothing about them that is not derived from it. There is no
 * row anywhere recording what a studio THINKS of a client — no note, no source,
 * no tag — and that absence is real rather than an oversight on this page:
 * employment aside, nothing in this system is stored that an edge can supply,
 * and a note is the next thing with no edge behind it.
 *
 * Readings first, then contact in a rail beside the work, as on a team
 * profile: what they have booked, what is next, what they have spent.
 */
export default async function ClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;

  const [client, work, invoices] = await Promise.all([readClient(id), workFor(id), clientInvoices(id)]);
  if (!client) notFound();
  const faces = await avatarUrls(who.studioId, [client.avatarPath]);
  const face = client.avatarPath ? faces.get(client.avatarPath) ?? null : null;

  const readings = [
    {
      label: 'Bookings',
      value: String(client.bookings),
      detail: client.waiting > 0
        ? `${client.waiting} awaiting an answer`
        : 'Agreed bookings',
    },
    { label: 'Next shoot', value: client.next ? on(client.next) : 'No date set' },
    { label: 'Last shot', value: client.last ? on(client.last) : 'No shoots yet' },
    {
      label: 'Spent on prints',
      value: client.spent > 0 ? money(client.spent, client.currency) : '—',
    },
    { label: 'Client since', value: on(client.since) },
  ];

  const today = new Date().toLocaleDateString('en-CA');
  const byDayAsc = (a: ClientBooking, b: ClientBooking) =>
    (a.on ?? '').localeCompare(b.on ?? '') || (a.at ?? '').localeCompare(b.at ?? '');
  const upcoming = work.filter((b) => b.on && b.on >= today).sort(byDayAsc);
  const undated = work.filter((b) => !b.on);
  const earlier = work.filter((b) => b.on && b.on < today).sort((a, b) => byDayAsc(b, a));
  const upcomingDays = [...new Map(
    upcoming.map((b) => [b.on!, upcoming.filter((x) => x.on === b.on)] as const),
  )].map(([onDay, items]) => ({ on: onDay, items }));

  return (
    <div className="q-page q-profile-page">
      <header className="q-page-header q-profile-header">
        <div>
          <p className="q-eyebrow">
            <Link className="q-profile-back" href="/clients">Clients</Link>
          </p>
          <div className="q-row q-row-sm">
            <PersonAvatar name={client.name} url={face} large />
            <div>
              <h1 className="q-page-title">{client.name}</h1>
              <p className="q-page-subtitle">{sayClient(client)}</p>
            </div>
          </div>
        </div>
        <div className="q-row q-row-sm">
          <AvatarControls target={{ kind: 'client', personId: client.id }} hasAvatar={Boolean(client.avatarPath)} />
          <Link className="q-btn q-btn-secondary q-btn-sm" href={`/clients/${client.id}/edit`}>
            Change details
          </Link>
        </div>
      </header>

      <dl className="q-dash-readings q-profile-readings">
        {readings.map((reading) => (
          <div key={reading.label} className="q-dash-reading">
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            {'detail' in reading && reading.detail && <small>{reading.detail}</small>}
          </div>
        ))}
      </dl>

      <div className="q-profile-grid">
        <aside className="q-card q-profile-card q-dash-span4" aria-labelledby="client-contact-heading">
          <div>
            <h2 id="client-contact-heading" className="q-section-title">Contact</h2>
          </div>
          <dl className="q-profile-contact">
            <div>
              <dt>Email</dt>
              <dd>
                {client.email
                  ? <a href={`mailto:${client.email}`}>{client.email}</a>
                  : <span className="q-profile-absent">No email address</span>}
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                {client.phone
                  ? <a href={`tel:${client.phone.replace(/\s+/g, '')}`}>{client.phone}</a>
                  : <span className="q-profile-absent">No phone number</span>}
              </dd>
            </div>
            <div>
              <dt>Client since</dt>
              <dd>{on(client.since)}</dd>
            </div>
          </dl>

          {client.spent > 0 && (
            <div className="q-stack q-stack-xs">
              <p className="q-section-title">
                {money(client.spent, client.currency)} spent on prints
              </p>
              <Link className="q-auth-link" href="/orders">Orders</Link>
            </div>
          )}
          {/*
            * No account state. Nothing can give a client one yet, so it said
            * the same thing on every client and offered nothing to do about
            * it. It comes back attached to the invite, not before.
            */}
        </aside>

        <div className="q-profile-main q-dash-span8">
          <section className="q-card q-profile-card" aria-labelledby="client-work-heading">
            <header>
              <h2 className="q-reading" id="client-work-heading">
                {work.length === 0
                  ? 'No bookings'
                  : `${work.length} ${work.length === 1 ? 'booking' : 'bookings'}`}
              </h2>
            </header>
            {upcomingDays.map((day) => (
              <section key={day.on} aria-label={dayHeading.format(new Date(`${day.on}T00:00:00Z`))}>
                <h3 className="q-profile-day-heading">
                  {dayHeading.format(new Date(`${day.on}T00:00:00Z`))}
                  {day.on === today && <span className="q-profile-today">Today</span>}
                  <span className="q-profile-day-count">{countWord(day.items.length)}</span>
                </h3>
                {day.items.map((booking) => <BookingRow key={booking.id} booking={booking} />)}
              </section>
            ))}

            {undated.length > 0 && (
              <section aria-label="No date set">
                <h3 className="q-profile-day-heading">
                  No date set
                  <span className="q-profile-day-count">{countWord(undated.length)}</span>
                </h3>
                {undated.map((booking) => <BookingRow key={booking.id} booking={booking} />)}
              </section>
            )}

            {earlier.length > 0 && (
              <section aria-label="Earlier bookings">
                <h3 className="q-profile-day-heading">
                  Earlier
                  <span className="q-profile-day-count">{countWord(earlier.length)}</span>
                </h3>
                {earlier.map((booking) => <BookingRow key={booking.id} booking={booking} earlier />)}
              </section>
            )}
          </section>

          <section className="q-card q-profile-card" aria-labelledby="client-billing">
            <header>
              <h2 className="q-reading" id="client-billing">Booking payments</h2>
            </header>
            {invoices === null && <p className="q-note q-note-bad">Booking payments unavailable</p>}
            {invoices?.length === 0 && <p className="q-empty">No booking invoices</p>}
            {invoices?.map((invoice) => {
              const { balance, status } = invoiceBalance(invoice);
              const invoicePath = `/invoice/${invoice.shareToken}`;

              return (
                <article className="q-card q-stack q-stack-sm" key={invoice.number}>
                  <header className="q-stack q-stack-xs">
                    <h3 className="q-reading">Invoice {invoice.number}</h3>
                    <p className="q-note q-invoice-text">{invoice.description}</p>
                    <p className="q-meta">{on(invoice.issuedAt)} · {status}</p>
                  </header>
                  <p className="q-note">
                    {money(invoice.totalMinor, invoice.currency)} total
                    {balance > 0 && ` · ${money(balance, invoice.currency)} due`}
                  </p>
                  <div className="q-row q-row-sm">
                    <a className="q-auth-link" href={invoicePath}>View invoice</a>
                    <Link className="q-auth-link" href={`/bookings/${invoice.bookingId}#booking-payments`}>
                      Open booking
                    </Link>
                  </div>
                  {invoice.voidedAt === null && (
                    <InvoiceReceipts payments={invoice.payments} currency={invoice.currency} invoicePath={invoicePath} />
                  )}
                </article>
              );
            })}
          </section>
        </div>
      </div>
    </div>
  );
}
