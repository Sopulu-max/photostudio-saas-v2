import Link from 'next/link';
import { ArrowUpRight, Image as ImageIcon, Video } from 'lucide-react';
import type { StudioOverview } from '@/weave/dashboard/overview';
import { deadlineLabel, sayToday, type GalleryDeadline, type ScheduledShoot } from '@/weave/dashboard/shape';
import { displayMoney } from '@/weave/dashboard/sections';
import { money } from '@/weave/store/shape';

const fullDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

/**
 * The day itself, before the period readings.
 *
 * Today's diary first — the shoots and gallery deadlines already loaded for
 * the week — then the figures for the day: money in, clients added, orders,
 * deadlines. The period control below never changes this band.
 */
export function TodayBand({ today, figures, primaryCurrency, shoots, deadlines }: {
  today: string;
  figures: StudioOverview['today'];
  primaryCurrency: string;
  shoots: ScheduledShoot[] | null;
  deadlines: GalleryDeadline[] | null;
}) {
  const todayShoots = shoots?.filter((shoot) => shoot.on === today) ?? [];
  const todayDeadlines = deadlines?.filter((deadline) => deadline.on === today) ?? [];
  const receipts = figures.receipts.length > 0 ? displayMoney(figures.receipts) : null;

  const readings = [
    { label: 'Received today', value: displayMoney(figures.receipts, money(0, primaryCurrency)), detail: 'Invoices and orders' },
    { label: 'Shoots today', value: String(figures.shoots), detail: 'Scheduled today' },
    { label: 'Requests today', value: String(figures.requests), detail: 'Unanswered' },
    { label: 'Clients added', value: String(figures.clientsAdded), detail: 'New records' },
    { label: 'Orders placed', value: String(figures.ordersPlaced), detail: `${figures.ordersPaid} paid` },
    { label: 'Deadlines today', value: String(figures.deadlines), detail: 'Galleries' },
  ];

  return (
    <section className="q-card q-dash-section q-dash-today q-dash-span12" aria-labelledby="dash-today-heading">
      <header className="q-dash-section-head">
        <div>
          <p className="q-eyebrow">Today</p>
          <h2 id="dash-today-heading" className="q-dashboard-heading">
            <time dateTime={today}>{fullDate.format(new Date(`${today}T00:00:00Z`))}</time>
          </h2>
          <p className="q-dash-section-reading">
            {sayToday({
              shoots: figures.shoots,
              receipts,
              clientsAdded: figures.clientsAdded,
              ordersPlaced: figures.ordersPlaced,
              deadlines: figures.deadlines,
              requests: figures.requests,
            })}
          </p>
        </div>
        <Link className="q-dashboard-section-link" href="/calendar">
          Calendar <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </header>

      <dl className="q-dash-readings">
        {readings.map((reading) => (
          <div key={reading.label} className="q-dash-reading">
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            <small>{reading.detail}</small>
          </div>
        ))}
      </dl>

      <div className="q-dash-today-diary">
        {shoots === null && <p className="q-note q-note-bad">Shoot schedule unavailable</p>}
        {deadlines === null && <p className="q-note q-note-bad">Gallery deadlines unavailable</p>}
        {shoots !== null && deadlines !== null && todayShoots.length === 0 && todayDeadlines.length === 0 && (
          <p className="q-dashboard-empty">No shoots or gallery deadlines today</p>
        )}
        {todayShoots.map((shoot) => (
          <Link href={`/bookings/${shoot.id}`} className="q-dashboard-agenda-entry q-plain-link" key={shoot.id}>
            <span className="q-dashboard-agenda-time">{shoot.at?.slice(0, 5) ?? 'Time unset'}</span>
            <span className="q-dashboard-entry-icon"><Video size={15} aria-hidden="true" /></span>
            <span className="q-dashboard-row-label">
              <strong>{shoot.occasion ?? shoot.clientName ?? 'Booking'}</strong>
              <span>{[shoot.occasion && shoot.clientName, shoot.crew.join(', ')].filter(Boolean).join(' · ')}</span>
              {shoot.needsCrew && <span className="q-warm">No crew assigned</span>}
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        ))}
        {todayDeadlines.map((deadline) => (
          <Link
            href={`/galleries/${deadline.gallery.id}?panel=${deadline.kind === 'expiry' ? 'sharing' : 'activity'}`}
            className="q-dashboard-agenda-entry q-plain-link"
            key={`${deadline.kind}:${deadline.id}`}
          >
            <span className="q-dashboard-agenda-time">Due</span>
            <span className="q-dashboard-entry-icon"><ImageIcon size={15} aria-hidden="true" /></span>
            <span className="q-dashboard-row-label">
              <strong>{deadline.title}</strong>
              <span>{deadlineLabel(deadline)}{deadline.kind !== 'expiry' && ` · ${deadline.gallery.name}`}</span>
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}
