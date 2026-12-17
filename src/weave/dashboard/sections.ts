import { money } from '@/weave/store/shape';
import type { CurrencyAmount, StudioOverview } from './overview';

/**
 * The dashboard, read by module.
 *
 * One scoped overview read; the page is sections built from it, each with the
 * same anatomy — eyebrow, heading, a one-line reading, the figures that
 * matter (today, this period, open), and a door into the module that owns the
 * facts. Pure, so the readings can be pinned without a browser, as the
 * bookings register is.
 */

export type SectionReading = {
  label: string;
  value: string;
  detail?: string;
  warn?: boolean;
};

export type DashboardSectionModel = {
  id: string;
  eyebrow: string;
  heading: string;
  reading: string;
  readings: SectionReading[];
  href?: string;
  linkLabel?: string;
};

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function displayMoney(amounts: CurrencyAmount[], empty = '—'): string {
  return amounts.length ? amounts.map(({ amount, currency }) => money(amount, currency)).join(' · ') : empty;
}

function zeroMoney(overview: StudioOverview): string {
  return money(0, overview.primaryCurrency);
}

function deltaDetail(overview: StudioOverview): string | undefined {
  const delta = overview.receiptsBreakdown.deltaPct;
  if (delta === null) return undefined;
  return `${delta >= 0 ? '+' : ''}${delta}% vs prior period`;
}

export function moneySection(overview: StudioOverview): DashboardSectionModel {
  const { payments, orders, receiptsBreakdown, today, range } = overview;
  return {
    id: 'dash-money-heading',
    eyebrow: 'Money',
    heading: 'Payments and orders',
    reading: payments.outstanding.length > 0
      ? `${displayMoney(payments.outstanding)} outstanding`
      : 'No outstanding balance',
    readings: [
      {
        label: 'Received today',
        value: displayMoney(today.receipts, zeroMoney(overview)),
        detail: 'Invoices and orders',
      },
      {
        label: 'Received this month',
        value: displayMoney(receiptsBreakdown.combined, zeroMoney(overview)),
        detail: deltaDetail(overview),
        warn: (receiptsBreakdown.deltaPct ?? 0) < 0,
      },
      {
        label: 'Outstanding',
        value: displayMoney(payments.outstanding),
        detail: `${count(payments.open, 'open invoice', 'open invoices')}`,
        warn: payments.open > 0,
      },
      {
        label: 'Invoices issued',
        value: String(payments.issued),
        detail: range.label,
      },
      {
        label: 'Orders to fulfil',
        value: String(orders.toFulfil),
        detail: `${count(orders.unpaid, 'unpaid order', 'unpaid orders')}`,
        warn: orders.toFulfil > 0,
      },
      {
        label: 'Orders placed',
        value: String(orders.placed),
        detail: range.label,
      },
    ],
    href: '/payments',
    linkLabel: 'Payments',
  };
}

const occasionDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});

export function bookingsSection(overview: StudioOverview): DashboardSectionModel {
  const { bookings, today } = overview;
  const nextOccasion = bookings.upcomingOccasions[0];
  return {
    id: 'dash-bookings-heading',
    eyebrow: 'Bookings',
    heading: 'Pipeline',
    reading: `${count(bookings.open, 'open booking', 'open bookings')} · ${count(bookings.requests, 'request', 'requests')}`,
    readings: [
      {
        label: 'Shoots today',
        value: String(today.shoots),
        detail: 'Scheduled today',
      },
      {
        label: 'Open bookings',
        value: String(bookings.open),
        detail: `${count(bookings.scheduled, 'scheduled', 'scheduled')} this month`,
      },
      {
        label: 'Requests',
        value: String(bookings.requests),
        detail: 'Awaiting an answer',
        warn: bookings.requests > 0,
      },
      {
        label: 'Next seven days',
        value: String(bookings.nextSeven),
        detail: count(bookings.unstaffed, 'shoot', 'shoots') + ' without crew',
        warn: bookings.unstaffed > 0,
      },
      {
        label: 'Next occasion',
        value: nextOccasion?.label ?? 'None ahead',
        detail: nextOccasion
          ? `Next on ${occasionDay.format(new Date(`${nextOccasion.nextOn}T00:00:00Z`))}`
          : 'Nothing dated in 30 days',
      },
      {
        label: 'No date set',
        value: String(bookings.undated),
        detail: 'Accepted bookings',
      },
      {
        label: 'Created this month',
        value: String(bookings.createdInRange),
        detail: `${bookings.previousCreatedInRange} in prior month`,
      },
    ],
    href: '/bookings',
    linkLabel: 'Bookings',
  };
}

export function clientsSection(overview: StudioOverview): DashboardSectionModel {
  const { clients, range } = overview;
  return {
    id: 'dash-clients-heading',
    eyebrow: 'Clients',
    heading: 'Client base',
    reading: clients.awaiting > 0
      ? `${count(clients.total, 'client', 'clients')} · ${count(clients.awaiting, 'awaiting an answer', 'awaiting an answer')}`
      : count(clients.total, 'client', 'clients'),
    readings: [
      {
        label: 'Total clients',
        value: String(clients.total),
        detail: 'People with a booking',
      },
      {
        label: 'Added today',
        value: String(overview.today.clientsAdded),
        detail: 'New client records',
      },
      {
        label: 'Added this month',
        value: String(clients.new),
        detail: range.label,
      },
      {
        label: 'Repeat clients',
        value: String(clients.repeat),
        detail: 'More than one accepted booking',
      },
      {
        label: 'Awaiting an answer',
        value: String(clients.awaiting),
        detail: 'Requests unanswered',
        warn: clients.awaiting > 0,
      },
    ],
    href: '/clients',
    linkLabel: 'Clients',
  };
}

export function galleriesSection(overview: StudioOverview): DashboardSectionModel {
  const { galleries } = overview;
  return {
    id: 'dash-galleries-heading',
    eyebrow: 'Galleries',
    heading: 'Delivery',
    reading: `${count(galleries.published, 'published gallery', 'published galleries')} · ${count(galleries.drafts, 'draft', 'drafts')}`,
    readings: [
      {
        label: 'Total galleries',
        value: String(galleries.total),
      },
      {
        label: 'Published',
        value: String(galleries.published),
        detail: 'Shared with clients',
      },
      {
        label: 'Drafts',
        value: String(galleries.drafts),
        detail: 'Not yet shared',
      },
      {
        label: 'Shared today',
        value: String(overview.today.galleriesShared),
      },
      {
        label: 'Expiring · seven days',
        value: String(galleries.expiring),
        detail: 'Client access ends',
        warn: galleries.expiring > 0,
      },
      {
        label: 'Selections due',
        value: String(galleries.selectionsDue),
        detail: 'Due within seven days',
        warn: galleries.selectionsDue > 0,
      },
    ],
    href: '/galleries',
    linkLabel: 'Galleries',
  };
}

export function teamSection(overview: StudioOverview): DashboardSectionModel {
  const { team, bookings } = overview;
  return {
    id: 'dash-team-heading',
    eyebrow: 'Team',
    heading: 'Team today',
    reading: `${count(team.active, 'active member', 'active members')} · ${count(team.roles, 'position', 'positions')}`,
    readings: [
      {
        label: 'Active members',
        value: String(team.active),
      },
      {
        label: 'Positions',
        value: String(team.roles),
        detail: 'Distinct positions held',
      },
      {
        label: 'Upcoming assignments',
        value: String(team.assigned),
        detail: 'Crew places · next seven days',
      },
      {
        label: 'Shoots without crew',
        value: String(bookings.unstaffed),
        detail: 'Next seven days',
        warn: bookings.unstaffed > 0,
      },
    ],
    href: '/team',
    linkLabel: 'Team',
  };
}

export function catalogueSection(overview: StudioOverview): DashboardSectionModel {
  const { packages, deliverables, store } = overview;
  return {
    id: 'dash-catalogue-heading',
    eyebrow: 'Packages',
    heading: 'Packages and store',
    reading: `${count(packages.published, 'published package', 'published packages')} · ${count(store.products, 'product', 'products')}`,
    readings: [
      {
        label: 'Packages',
        value: String(packages.total),
        detail: `${count(packages.published, 'published', 'published')} · ${count(packages.drafts, 'draft', 'drafts')}`,
      },
      {
        label: 'Digital deliverables',
        value: String(deliverables.digital),
      },
      {
        label: 'Physical deliverables',
        value: String(deliverables.physical),
      },
      {
        label: 'Products',
        value: String(store.products),
        detail: `${count(store.variants, 'variant', 'variants')}`,
      },
      {
        label: 'Price lists',
        value: String(store.priceLists),
      },
    ],
    href: '/packages',
    linkLabel: 'Packages',
  };
}

export function followUpsSection(overview: StudioOverview): DashboardSectionModel {
  const { followUps, range } = overview;
  return {
    id: 'dash-followups-heading',
    eyebrow: 'Follow-ups',
    heading: 'Messages',
    reading: `${count(followUps.active, 'active automation', 'active automations')} · ${count(followUps.sent, 'message', 'messages')} sent this month`,
    readings: [
      {
        label: 'Active automations',
        value: String(followUps.active),
      },
      {
        label: 'Paused automations',
        value: String(followUps.paused),
      },
      {
        label: 'Sent this month',
        value: String(followUps.sent),
        detail: range.label,
      },
    ],
    href: '/automations',
    linkLabel: 'Follow-ups',
  };
}

export function activitySection(overview: StudioOverview): DashboardSectionModel {
  const total = overview.activity.reduce((sum, entry) => sum + entry.value, 0);
  const todayEntry = overview.activity[overview.activity.length - 1];
  const busiest = overview.activity.reduce(
    (best, entry) => (entry.value > best.value ? entry : best),
    overview.activity[0] ?? { label: '—', value: 0 },
  );
  return {
    id: 'dash-activity-heading',
    eyebrow: 'Activity',
    heading: 'Recent activity',
    reading: `${count(total, 'recorded entry', 'recorded entries')} · last seven days`,
    readings: [
      {
        label: 'Recorded today',
        value: String(todayEntry?.value ?? 0),
      },
      {
        label: 'Recorded · seven days',
        value: String(total),
        detail: 'All areas',
      },
      {
        label: 'Busiest day',
        value: busiest.label,
        detail: count(busiest.value, 'entry', 'entries'),
      },
    ],
  };
}
