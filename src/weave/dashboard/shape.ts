import type { GalleryHubRequestSummary } from '@/weave/galleries/shape';

/** The dashboard reads scheduled work and outstanding commitments. */

export type UnansweredRequest = {
  id: string;
  clientName: string | null;
  wants: string | null;
  requestedAt: string;
};

/** A gallery with files in it that has yet to be shared. */
export type NotHandedOver = {
  bookingId: string | null;
  clientName: string | null;
  galleryId: string;
  galleryName: string;
  /** How many pictures are sitting in it, unseen. */
  have: number;
};

export type ShortOfPromise = {
  galleryId: string;
  bookingId: string | null;
  name: string;
  have: number;
  promised: number;
};

export type NotSent = {
  id: string;
  clientName: string | null;
  paidAt: string;
};

export type Dashboard = {
  unanswered: UnansweredRequest[];
  unscheduled: DashboardBooking[];
  notHandedOver: NotHandedOver[];
  shortOfPromise: ShortOfPromise[];
  notSent: NotSent[];
};

export type DashboardBooking = {
  id: string;
  occasion: string | null;
  clientName: string | null;
};

export type ScheduledShoot = DashboardBooking & {
  on: string;
  at: string | null;
  crew: string[];
  needsCrew: boolean;
};

export type DeadlineGallery = {
  id: string;
  bookingId: string | null;
  name: string;
};

export type GalleryDeadline = {
  id: string;
  on: string;
  title: string;
  gallery: DeadlineGallery;
} & (
  | { kind: 'selection' }
  | { kind: 'hub'; purpose: GalleryHubRequestSummary['purpose'] }
  | { kind: 'expiry' }
);

const hubLabels = {
  selection: 'Selection due', album: 'Album review due', retouch: 'Retouching due', approval: 'Approval due',
};

export function deadlineLabel(deadline: GalleryDeadline) {
  return deadline.kind === 'hub' ? hubLabels[deadline.purpose]
    : deadline.kind === 'selection' ? 'Client selection due' : 'Gallery access expires';
}

export function staffingGaps(shoots: ScheduledShoot[]): ScheduledShoot[] {
  return shoots.filter((shoot) => shoot.needsCrew);
}

/** An inclusive seven-day window starting on the given calendar day. */
export function scheduleThrough(today: string): string {
  const last = new Date(`${today}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + 6);
  return last.toISOString().slice(0, 10);
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Whole days between two dates, by calendar day rather than by hours. */
export function daysSince(iso: string, today: Date): number {
  const then = new Date(iso);
  const a = Date.UTC(then.getUTCFullYear(), then.getUTCMonth(), then.getUTCDate());
  const b = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/**
 * How long something has been outstanding, as a duration.
 *
 * A figure, not a narration. "Since Tuesday" is useless by the following
 * week and "4320 minutes" is useless always.
 */
export function sayWaiting(iso: string, today: Date): string {
  const days = daysSince(iso, today);
  if (days === 0) return 'Today';
  return count(days, 'day', 'days');
}

/*
 * TERSE. No full stops, no second clause, no connective tissue.
 *
 * A sentence with a full stop is prose, and six of them stacked up is a
 * report ABOUT the studio rather than the studio itself. An app states a
 * thing and gets out of the way; the detail belongs on the rows underneath,
 * where it sits beside the row it is true of.
 */
export function sayUnanswered(rows: UnansweredRequest[]): string {
  if (rows.length === 0) return 'No unanswered requests';
  return `${count(rows.length, 'unanswered request', 'unanswered requests')}`;
}

export function sayNotHandedOver(rows: NotHandedOver[]): string {
  if (rows.length === 0) return 'No galleries awaiting sharing';
  return `${count(rows.length, 'gallery', 'galleries')} not handed over`;
}

export function sayShortOfPromise(rows: ShortOfPromise[]): string {
  if (rows.length === 0) return 'No incomplete shared galleries';
  const owed = rows.reduce((n, r) => n + (r.promised - r.have), 0);
  return `${count(rows.length, 'gallery', 'galleries')} short by ${count(owed, 'file', 'files')}`;
}

export function sayNotSent(rows: NotSent[]): string {
  if (rows.length === 0) return 'No paid orders awaiting fulfilment';
  return `${count(rows.length, 'paid order', 'paid orders')} awaiting fulfilment`;
}

/** How many things are somebody's move. */
export function outstanding(d: Dashboard, unstaffed: number): number {
  return d.unanswered.length + d.unscheduled.length + d.notHandedOver.length
    + d.shortOfPromise.length + d.notSent.length + unstaffed;
}

/**
 * The line under the title.
 *
 * A figure and a noun. No exhortation, and nothing addressed to whoever is
 * reading it.
 */
export function sayStanding(d: Dashboard, unstaffed: number | null): string {
  if (unstaffed === null) return 'Outstanding total unavailable';
  const n = outstanding(d, unstaffed);
  return n === 0 ? 'Nothing outstanding' : `${count(n, 'item', 'items')} outstanding`;
}

export type TodayReading = {
  shoots: number;
  /** Receipts for the day, already formatted, or null when nothing came in. */
  receipts: string | null;
  clientsAdded: number;
  ordersPlaced: number;
  deadlines: number;
  requests: number;
};

/**
 * The line under the title, for the day itself.
 *
 * The period readings answer "how is the month going"; this one answers the
 * question a studio actually opens the page with. Absences are omitted rather
 * than read as zeros, and a day with nothing in it says so plainly.
 */
export function sayToday(t: TodayReading): string {
  const parts: string[] = [];
  if (t.shoots > 0) parts.push(count(t.shoots, 'shoot', 'shoots'));
  if (t.receipts) parts.push(`${t.receipts} received`);
  if (t.clientsAdded > 0) parts.push(`${count(t.clientsAdded, 'client', 'clients')} added`);
  if (t.ordersPlaced > 0) parts.push(count(t.ordersPlaced, 'order', 'orders'));
  if (t.deadlines > 0) parts.push(count(t.deadlines, 'deadline', 'deadlines'));
  if (t.requests > 0) parts.push(count(t.requests, 'request', 'requests'));
  return parts.length > 0 ? parts.join(' · ') : 'Nothing recorded today';
}

export type WorkQueueCategory = 'request' | 'schedule' | 'crew' | 'gallery' | 'order';

export type WorkQueueItem = {
  id: string;
  category: WorkQueueCategory;
  title: string;
  detail: string;
  statusLabel: string;
  tone: 'neutral' | 'warn';
  progress: { current: number; target: number } | null;
  age: string;
  href: string;
};

/** Build an ordered, actionable queue from the dashboard's live readings. */
export function buildWorkQueue(
  dashboard: Dashboard & { unpaidOrders?: { id: string; clientName: string | null; placedAt: string }[] },
  shoots: ScheduledShoot[] | null,
  today: Date,
): WorkQueueItem[] {
  const items: WorkQueueItem[] = [];

  for (const r of dashboard.unanswered) {
    items.push({
      id: `request:${r.id}`,
      category: 'request',
      title: r.clientName ?? 'Enquiry',
      detail: r.wants ?? 'Booking request',
      statusLabel: 'Request',
      tone: daysSince(r.requestedAt, today) >= 2 ? 'warn' : 'neutral',
      progress: null,
      age: sayWaiting(r.requestedAt, today),
      href: `/bookings/requests#request-${r.id}`,
    });
  }

  for (const s of staffingGaps(shoots ?? [])) {
    items.push({
      id: `crew:${s.id}`,
      category: 'crew',
      title: s.occasion ?? s.clientName ?? 'Scheduled shoot',
      detail: s.occasion && s.clientName ? s.clientName : 'Crew unassigned',
      statusLabel: 'No crew',
      tone: 'warn',
      progress: null,
      age: s.on,
      href: `/bookings/${s.id}`,
    });
  }

  for (const b of dashboard.unscheduled) {
    items.push({
      id: `schedule:${b.id}`,
      category: 'schedule',
      title: b.occasion ?? b.clientName ?? 'Booking',
      detail: b.occasion && b.clientName ? b.clientName : 'Accepted, awaiting date',
      statusLabel: 'No date set',
      tone: 'neutral',
      progress: null,
      age: 'Undated',
      href: `/bookings/${b.id}`,
    });
  }

  for (const g of dashboard.notHandedOver) {
    items.push({
      id: `unshared:${g.galleryId}`,
      category: 'gallery',
      title: g.galleryName,
      detail: `${g.have} ${g.have === 1 ? 'file' : 'files'} ready${g.clientName ? ` · ${g.clientName}` : ''}`,
      statusLabel: 'Unshared',
      tone: 'neutral',
      progress: { current: 0, target: 1 },
      age: 'Ready',
      href: `/galleries/${g.galleryId}`,
    });
  }

  for (const g of dashboard.shortOfPromise) {
    items.push({
      id: `short:${g.galleryId}`,
      category: 'gallery',
      title: g.name,
      detail: `${g.have} of ${g.promised} delivered`,
      statusLabel: 'Short of promise',
      tone: 'warn',
      progress: { current: g.have, target: g.promised },
      age: `${g.promised - g.have} owed`,
      href: `/galleries/${g.galleryId}`,
    });
  }

  for (const o of dashboard.notSent) {
    items.push({
      id: `order-paid:${o.id}`,
      category: 'order',
      title: o.clientName ?? 'Gallery order',
      detail: 'Paid, awaiting fulfilment',
      statusLabel: 'To fulfil',
      tone: daysSince(o.paidAt, today) >= 3 ? 'warn' : 'neutral',
      progress: { current: 1, target: 2 },
      age: sayWaiting(o.paidAt, today),
      href: `/orders#order-${o.id}`,
    });
  }

  for (const o of dashboard.unpaidOrders ?? []) {
    items.push({
      id: `order-unpaid:${o.id}`,
      category: 'order',
      title: o.clientName ?? 'Gallery order',
      detail: 'Placed, payment unrecorded',
      statusLabel: 'Unpaid',
      tone: 'neutral',
      progress: { current: 0, target: 2 },
      age: sayWaiting(o.placedAt, today),
      href: `/orders#order-${o.id}`,
    });
  }

  return items;
}
