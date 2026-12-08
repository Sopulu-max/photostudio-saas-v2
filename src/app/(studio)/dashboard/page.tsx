import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { whatIsDue } from '@/weave/automations/actions';
import { theDashboard, upcomingDeadlines, upcomingShoots } from '@/weave/dashboard/actions';
import { recentStudioActivity } from '@/weave/dashboard/activity';
import { deadlineLabel, sayWaiting, staffingGaps, type Dashboard, type GalleryDeadline, type ScheduledShoot } from '@/weave/dashboard/shape';
import { bookingPaymentOverview } from '@/weave/payments/queries';
import { money } from '@/weave/store/shape';
import { whoIsAsking } from '@/weave/studio';
import { StudioActivityTimeline, StudioAgenda } from './DashboardTimelines';

export const dynamic = 'force-dynamic';

const fullDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
const shortDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

type RecordLink = { id: string; title: string; detail: ReactNode; href: string };

function DashboardPanel({ id, title, href, link, children }: {
  id: string; title: string; href: string; link: string; children: ReactNode;
}) {
  return (
    <section className="q-card q-dashboard-panel" aria-labelledby={id}>
      <header className="q-dashboard-panel-head">
        <h2 className="q-dashboard-heading" id={id}>{title}</h2>
        <Link className="q-dashboard-section-link" href={href}>{link} <ArrowUpRight size={14} aria-hidden="true" /></Link>
      </header>
      {children}
    </section>
  );
}

function RecordRows({ records }: { records: RecordLink[] }) {
  return (
    <ul className="q-dashboard-records">
      {records.map((record) => (
        <li key={record.id}>
          <Link href={record.href} className="q-dashboard-record q-plain-link">
            <span className="q-dashboard-row-label">
              <strong>{record.title}</strong>
              <span>{record.detail}</span>
            </span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RecordGroup({ title, records }: { title: string; records: RecordLink[] }) {
  if (records.length === 0) return null;
  return (
    <div className="q-dashboard-record-group">
      <h3>{title} <span>{records.length}</span></h3>
      <RecordRows records={records.slice(0, 3)} />
      {records.length > 3 && <details className="q-dashboard-more-records">
        <summary>Show {records.length - 3} more</summary>
        <RecordRows records={records.slice(3)} />
      </details>}
    </div>
  );
}

function BookingsPanel({ work, shoots, today }: { work: Dashboard | null; shoots: ScheduledShoot[] | null; today: string }) {
  const requests = work?.unanswered.map((request) => ({
    id: request.id, title: request.clientName ?? 'Unnamed client', href: `/bookings/requests#request-${request.id}`,
    detail: [request.wants, sayWaiting(request.requestedAt, asDate(today))].filter(Boolean).join(' · '),
  })) ?? [];
  const unstaffed = shoots ? staffingGaps(shoots).map((shoot) => ({
    id: shoot.id, title: shoot.occasion ?? shoot.clientName ?? 'Booking', href: `/bookings/${shoot.id}#booking-crew`,
    detail: [shoot.occasion && shoot.clientName, shortDate.format(asDate(shoot.on))].filter(Boolean).join(' · '),
  })) : [];
  const unscheduled = work?.unscheduled.map((booking) => ({
    id: booking.id, title: booking.occasion ?? booking.clientName ?? 'Booking',
    href: `/bookings/${booking.id}#on`, detail: booking.occasion && booking.clientName ? `${booking.clientName} · No date set` : 'No date set',
  })) ?? [];

  return (
    <DashboardPanel id="dashboard-bookings" title="Bookings" href="/bookings" link="All bookings">
      {work === null && <p className="q-note q-note-bad">Booking requests and undated bookings unavailable</p>}
      {shoots === null && <p className="q-note q-note-bad">Crew assignments unavailable</p>}
      {work && shoots && requests.length + unstaffed.length + unscheduled.length === 0 &&
        <p className="q-dashboard-empty">No requests, undated bookings, or crew gaps in this week’s schedule</p>}
      <RecordGroup title="Requests awaiting reply" records={requests} />
      <RecordGroup title="Shoots without crew this week" records={unstaffed} />
      <RecordGroup title="Bookings without a date" records={unscheduled} />
    </DashboardPanel>
  );
}

function GalleriesPanel({ work, overdue }: { work: Dashboard | null; overdue: GalleryDeadline[] | null }) {
  const late = overdue?.map((deadline) => ({
    id: `${deadline.kind}-${deadline.id}`, title: deadline.title, href: `/galleries/${deadline.gallery.id}?panel=activity`,
    detail: `${deadline.gallery.name} · ${deadlineLabel(deadline)} ${shortDate.format(asDate(deadline.on))}`,
  })) ?? [];
  const drafts = work?.notHandedOver.map((gallery) => ({
    id: gallery.galleryId, title: gallery.galleryName, href: `/galleries/${gallery.galleryId}`,
    detail: [gallery.clientName, `${gallery.have} ${gallery.have === 1 ? 'file' : 'files'} in draft`].filter(Boolean).join(' · '),
  })) ?? [];
  const short = work?.shortOfPromise.map((gallery) => ({
    id: gallery.galleryId, title: gallery.name, href: `/galleries/${gallery.galleryId}`,
    detail: `${gallery.have} of ${gallery.promised} promised files`,
  })) ?? [];

  return (
    <DashboardPanel id="dashboard-galleries" title="Gallery delivery" href="/galleries" link="Browse galleries">
      {work === null && <p className="q-note q-note-bad">Gallery delivery unavailable</p>}
      {overdue === null && <p className="q-note q-note-bad">Gallery deadlines unavailable</p>}
      {work && overdue && late.length + drafts.length + short.length === 0 &&
        <p className="q-dashboard-empty">No outstanding gallery delivery or overdue client work</p>}
      <RecordGroup title="Overdue client work" records={late} />
      <RecordGroup title="Booking galleries awaiting sharing" records={drafts} />
      <RecordGroup title="Shared galleries below the promised count" records={short} />
    </DashboardPanel>
  );
}

function PaymentsPanel({ today, payments }: { today: string; payments: Awaited<ReturnType<typeof bookingPaymentOverview>> }) {
  return (
    <DashboardPanel id="dashboard-payments" title="Booking payments" href="/payments" link="View payments">
      {payments === null ? <p className="q-note q-note-bad">Booking payments unavailable</p> : (
        <>
          <dl className="q-dashboard-money">
            <div>
              <dt>Received in {month.format(asDate(today))}</dt>
              {payments.received.length ? payments.received.map(([currency, amount]) =>
                <dd className="q-dashboard-amount" key={currency}>{money(amount, currency)}</dd>)
                : <dd className="q-dashboard-caption">No payments recorded</dd>}
            </div>
            <div>
              <dt>Outstanding balance</dt>
              {payments.outstanding.length ? payments.outstanding.map(([currency, amount]) =>
                <dd className="q-dashboard-amount" key={currency}>{money(amount, currency)}</dd>)
                : <dd className="q-dashboard-caption">No open balances</dd>}
              {payments.invoiceCount > 0 && <dd className="q-dashboard-caption">{payments.invoiceCount} open {payments.invoiceCount === 1 ? 'invoice' : 'invoices'}</dd>}
            </div>
          </dl>
          {payments.oldest.length > 0 && <div className="q-dashboard-record-group">
            <h3>Oldest open invoices</h3>
            <RecordRows records={payments.oldest.map((invoice) => ({
              id: String(invoice.number), title: `Invoice ${invoice.number}${invoice.clientName ? ` · ${invoice.clientName}` : ''}`,
              detail: `${invoice.status} · ${money(invoice.balance, invoice.currency)}`, href: `/payments/${invoice.number}`,
            }))} />
          </div>}
        </>
      )}
    </DashboardPanel>
  );
}

function OrdersPanel({ work, today }: { work: Awaited<ReturnType<typeof theDashboard>>; today: string }) {
  const paid = work?.notSent.map((order) => ({
    id: order.id, title: order.clientName ?? 'Unnamed customer', href: `/orders#order-${order.id}`,
    detail: `Paid · ${sayWaiting(order.paidAt, asDate(today))}`,
  })) ?? [];
  const awaiting = work?.unpaidOrders.map((order) => ({
    id: order.id, title: order.clientName ?? 'Unnamed customer', href: `/orders#order-${order.id}`,
    detail: `Placed · ${sayWaiting(order.placedAt, asDate(today))}`,
  })) ?? [];
  return (
    <DashboardPanel id="dashboard-orders" title="Orders" href="/orders" link="All orders">
      {work === null ? <p className="q-note q-note-bad">Order status unavailable</p>
        : paid.length + awaiting.length === 0 && <p className="q-dashboard-empty">No open gallery orders</p>}
      <RecordGroup title="Paid orders awaiting fulfilment" records={paid} />
      <RecordGroup title="Orders awaiting payment" records={awaiting} />
    </DashboardPanel>
  );
}

export default async function DashboardPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  const today = new Date().toLocaleDateString('en-CA');
  const head = await headers();
  const host = head.get('x-forwarded-host') ?? head.get('host') ?? 'localhost:3000';
  const protocol = head.get('x-forwarded-proto') ?? (/(^|\.)localhost(?::\d+)?$/.test(host) ? 'http' : 'https');
  const [work, shoots, deadlines, payments, activity, due] = await Promise.all([
    theDashboard(), upcomingShoots(today), upcomingDeadlines(today, { includeOverdue: true }),
    bookingPaymentOverview(today), recentStudioActivity(), whatIsDue(`${protocol}://${host}`).catch(() => null),
  ]);

  return (
    <div className="q-page q-page-wide q-dashboard">
      <header className="q-page-header">
        <div>
          <h1 className="q-page-title">Dashboard</h1>
          <p className="q-page-subtitle"><time dateTime={today}>{fullDate.format(asDate(today))}</time></p>
        </div>
        <Link className="q-btn q-btn-primary" href="/bookings/new"><Plus size={17} aria-hidden="true" /> New booking</Link>
      </header>

      <div className="q-dashboard-layout">
        <div className="q-dashboard-column">
          <StudioAgenda today={today} shoots={shoots} deadlines={deadlines?.filter((deadline) => deadline.on >= today) ?? null} />
          <BookingsPanel work={work} shoots={shoots} today={today} />
          <GalleriesPanel work={work} overdue={deadlines?.filter((deadline) => deadline.on < today) ?? null} />
        </div>
        <div className="q-dashboard-column">
          <StudioActivityTimeline entries={activity} />
          <PaymentsPanel today={today} payments={payments} />
          <OrdersPanel work={work} today={today} />
          <DashboardPanel id="dashboard-follow-ups" title="Follow-ups" href="/automations" link="Open follow-ups">
            {due === null ? <p className="q-note q-note-bad">Follow-ups unavailable</p>
              : !due.length ? <p className="q-dashboard-empty">No follow-ups due</p>
                : <RecordGroup title="Messages due" records={due.map((message) => {
                  const id = `${message.automationId}-${message.galleryId}-${message.personId}`;
                  return { id, title: message.toName, href: `/automations#follow-up-${id}`, detail: `${message.automationName} · ${message.galleryName}` };
                })} />}
          </DashboardPanel>
        </div>
      </div>
    </div>
  );
}
