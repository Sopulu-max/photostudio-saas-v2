import 'server-only';

import {
  BOOKING_STAGES, groupOccasions, occasionKeysOf,
  type BookingOccasion, type BookingStage, type Turn,
} from '@/weave/bookings/shape';
import { weave as db } from '@/weave/db';
import { invoiceBalance } from '@/weave/payments/shape';
import { orderOwed } from '@/weave/store/shape';
import { whoIsAsking } from '@/weave/studio';

export type OverviewPeriod = 'week' | 'month' | 'quarter' | 'year';

export type DateRange = {
  key: OverviewPeriod;
  label: string;
  from: string;
  through: string;
};

export type CurrencyAmount = { currency: string; amount: number };

export type RevenueBucket = {
  key: string;
  label: string;
  invoices: number;
  store: number;
  total: number;
};

export type StageBreakdownItem = {
  stage: BookingStage;
  label: string;
  count: number;
};

export type StudioOverview = {
  range: DateRange;
  primaryCurrency: string;
  bookings: {
    open: number;
    requests: number;
    scheduled: number;
    undated: number;
    nextSeven: number;
    unstaffed: number;
    createdInRange: number;
    previousCreatedInRange: number;
    byStage: StageBreakdownItem[];
    /** Types of occasion among the period's scheduled shoots, most-booked first, with their clients. */
    byOccasion: { label: string; count: number; clients: string[] }[];
    /** Types of occasion in the next thirty days, most imminent first, with their clients. */
    upcomingOccasions: { label: string; count: number; nextOn: string; clients: string[] }[];
  };
  clients: {
    total: number; new: number; repeat: number; awaiting: number;
    newest: { id: string; name: string | null; createdAt: string }[];
  };
  /** The day itself, read off the same rows as the period. Always today, whichever period is selected. */
  today: {
    receipts: CurrencyAmount[];
    shoots: number;
    requests: number;
    clientsAdded: number;
    ordersPlaced: number;
    ordersPaid: number;
    orderValue: CurrencyAmount[];
    deadlines: number;
    galleriesShared: number;
    bookingsCreated: number;
  };
  calendar: { shoots: number; deadlines: number; today: number };
  galleries: { total: number; published: number; drafts: number; expiring: number; selectionsDue: number };
  payments: { received: CurrencyAmount[]; outstanding: CurrencyAmount[]; issued: number; open: number };
  receiptsBreakdown: {
    invoices: CurrencyAmount[];
    store: CurrencyAmount[];
    combined: CurrencyAmount[];
    previousCombined: CurrencyAmount[];
    deltaPct: number | null;
  };
  revenueSeries: RevenueBucket[];
  sparklines: {
    receipts: number[];
    bookings: number[];
    orders: number[];
  };
  orders: { placed: number; previousPlaced: number; paid: number; unpaid: number; toFulfil: number; value: CurrencyAmount[] };
  store: { priceLists: number; products: number; variants: number };
  packages: { total: number; published: number; drafts: number };
  deliverables: { total: number; digital: number; physical: number };
  team: { active: number; roles: number; assigned: number; unstaffed: number };
  followUps: { active: number; paused: number; sent: number };
  activity: { label: string; value: number }[];
};

function dateAt(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function monthLabel(day: string) {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`));
}

const shortMonthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const shortWeekdayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

export function overviewRange(key: OverviewPeriod, today: string): DateRange {
  const current = new Date(`${today}T00:00:00Z`);
  if (key === 'week') return { key, label: 'Last 7 days', from: dateAt(today, -6), through: today };
  if (key === 'quarter') {
    const startMonth = Math.floor(current.getUTCMonth() / 3) * 3;
    const from = new Date(Date.UTC(current.getUTCFullYear(), startMonth, 1)).toISOString().slice(0, 10);
    return { key, label: `Q${Math.floor(current.getUTCMonth() / 3) + 1} ${current.getUTCFullYear()}`, from, through: today };
  }
  if (key === 'year') {
    const from = `${current.getUTCFullYear()}-01-01`;
    return { key, label: `${current.getUTCFullYear()}`, from, through: today };
  }
  return { key, label: monthLabel(today), from: `${today.slice(0, 7)}-01`, through: today };
}

/** Preceding comparison span of equal period type so deltas compare like for like. */
export function previousOverviewRange(key: OverviewPeriod, today: string): { from: string; through: string } {
  const current = new Date(`${today}T00:00:00Z`);
  if (key === 'week') {
    return { from: dateAt(today, -13), through: dateAt(today, -7) };
  }
  if (key === 'month') {
    const prevStart = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1));
    const prevLastDay = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 0)).getUTCDate();
    const prevThroughDay = Math.min(current.getUTCDate(), prevLastDay);
    const prevThrough = new Date(Date.UTC(prevStart.getUTCFullYear(), prevStart.getUTCMonth(), prevThroughDay));
    return { from: prevStart.toISOString().slice(0, 10), through: prevThrough.toISOString().slice(0, 10) };
  }
  if (key === 'quarter') {
    const startMonth = Math.floor(current.getUTCMonth() / 3) * 3;
    const prevStart = new Date(Date.UTC(current.getUTCFullYear(), startMonth - 3, 1));
    const prevEnd = new Date(Date.UTC(current.getUTCFullYear(), startMonth, 0));
    return { from: prevStart.toISOString().slice(0, 10), through: prevEnd.toISOString().slice(0, 10) };
  }
  const prevYear = current.getUTCFullYear() - 1;
  return { from: `${prevYear}-01-01`, through: `${prevYear}-12-31` };
}

type BucketWindow = { key: string; label: string; from: string; through: string };

function buildBuckets(range: DateRange): BucketWindow[] {
  if (range.key === 'week') {
    return Array.from({ length: 7 }, (_, i) => {
      const day = dateAt(range.from, i);
      return { key: day, label: shortWeekdayFmt.format(new Date(`${day}T00:00:00Z`)), from: day, through: day };
    });
  }

  if (range.key === 'month') {
    const yearMonth = range.from.slice(0, 7);
    const lastDay = Number(range.through.slice(8, 10));
    const spans = [
      [1, 7], [8, 14], [15, 21], [22, 31],
    ] as const;
    return spans
      .filter(([start]) => start <= lastDay)
      .map(([start, end], index) => {
        const clampedEnd = Math.min(end, lastDay);
        const pad = (n: number) => String(n).padStart(2, '0');
        return {
          key: `${yearMonth}-w${index + 1}`,
          label: `${start}–${clampedEnd}`,
          from: `${yearMonth}-${pad(start)}`,
          through: `${yearMonth}-${pad(clampedEnd)}`,
        };
      });
  }

  const fromDate = new Date(`${range.from}T00:00:00Z`);
  const throughDate = new Date(`${range.through}T00:00:00Z`);
  const buckets: BucketWindow[] = [];
  let year = fromDate.getUTCFullYear();
  let month = fromDate.getUTCMonth();
  while (year < throughDate.getUTCFullYear() || (year === throughDate.getUTCFullYear() && month <= throughDate.getUTCMonth())) {
    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month + 1, 0));
    const endDay = end.toISOString().slice(0, 10);
    buckets.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: shortMonthFmt.format(start),
      from: start.toISOString().slice(0, 10),
      through: endDay > range.through ? range.through : endDay,
    });
    month += 1;
    if (month > 11) { month = 0; year += 1; }
  }
  return buckets;
}

const inSpan = (value: string | null, from: string, through: string) =>
  Boolean(value && value.slice(0, 10) >= from && value.slice(0, 10) <= through);

const inRange = (value: string | null, range: DateRange) => inSpan(value, range.from, range.through);

const byCurrency = (rows: { currency: string; amount: number }[]): CurrencyAmount[] => {
  const totals = new Map<string, number>();
  for (const { currency, amount } of rows) totals.set(currency, (totals.get(currency) ?? 0) + amount);
  return Array.from(totals, ([currency, amount]) => ({ currency, amount })).sort((a, b) => a.currency.localeCompare(b.currency));
};

function deltaPercentage(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * One scoped reporting read for the dashboard. It reads facts already owned by
 * each module; no dashboard row or denormalised total is ever stored.
 */
export async function studioOverview(range: DateRange, today: string): Promise<StudioOverview | null> {
  const who = await whoIsAsking();
  if (!who) return null;
  const studio = who.studioId;
  const nextSeven = dateAt(today, 6);
  const activityFrom = dateAt(today, -6);
  const previousRange = previousOverviewRange(range.key, today);

  const [bookings, bookingOccasions, people, peoplePositions, galleries, selections, invoices, receipts, orders, priceLists, products, variants, packages, deliverables, automations, sends, events] = await Promise.all([
    db.from('bookings').select('id, client_id, created_at, requested_at, accepted_at, declined_at, scheduled_for, turn, stage, crew:crew(id)')
      .eq('studio_id', studio),
    db.from('booking_occasions').select('booking_id, occasion, occasion_on')
      .eq('studio_id', studio).order('position', { ascending: true }),
    db.from('people').select('id, name, created_at, joined_at, left_at').eq('studio_id', studio),
    db.from('people_positions').select('person_id, position_id').eq('studio_id', studio),
    db.from('galleries').select('id, created_at, shared_at, expires_on').eq('studio_id', studio),
    db.from('gallery_collections').select('id, due_on, submitted_at, kind').eq('studio_id', studio),
    db.from('booking_invoices').select('number, issued_at, voided_at, currency, total_minor, deposit_minor, invoice_received_minor')
      .eq('studio_id', studio),
    db.from('booking_payments').select('amount_minor, received_on, voided_at, invoice:booking_invoices!inner(currency, voided_at)')
      .eq('studio_id', studio).eq('invoice.studio_id', studio),
    db.from('orders').select('id, placed_at, paid_at, fulfilled_at, currency, discount_off, items:order_items(unit_price, quantity)')
      .eq('studio_id', studio),
    db.from('price_lists').select('id').eq('studio_id', studio),
    db.from('products').select('id').eq('studio_id', studio),
    db.from('product_variants').select('id').eq('studio_id', studio),
    db.from('packages').select('id, published_at').eq('studio_id', studio),
    db.from('deliverables').select('id, kind').eq('studio_id', studio),
    db.from('automations').select('id, active').eq('studio_id', studio),
    db.from('automation_sends').select('id, sent_at').eq('studio_id', studio).not('sent_at', 'is', null),
    db.from('events').select('id, at').eq('studio_id', studio).gte('at', `${activityFrom}T00:00:00Z`).lte('at', `${today}T23:59:59Z`),
  ]);

  const reads = { bookings, bookingOccasions, people, peoplePositions, galleries, selections, invoices, receipts, orders, priceLists, products, variants, packages, deliverables, automations, sends, events };
  for (const [name, result] of Object.entries(reads)) {
    if (result.error) console.error(`Dashboard overview could not read ${name}:`, result.error);
  }
  if (Object.values(reads).some((result) => result.error)) return null;

  const occasionsByBooking = new Map<string, BookingOccasion[]>();
  for (const row of (bookingOccasions.data ?? []) as unknown as { booking_id: string; occasion: string | null; occasion_on: string | null }[]) {
    const list = occasionsByBooking.get(row.booking_id) ?? [];
    list.push({ occasion: row.occasion, occasionOn: row.occasion_on });
    occasionsByBooking.set(row.booking_id, list);
  }
  const bookingRows = ((bookings.data ?? []) as unknown as {
    id: string; client_id: string | null; created_at: string; requested_at: string | null;
    accepted_at: string | null; declined_at: string | null; scheduled_for: string | null;
    turn: Turn; stage: BookingStage; crew: { id: string }[] | null;
  }[]).map((row) => ({ ...row, occasions: occasionsByBooking.get(row.id) ?? [] }));
  const clientIds = new Set(bookingRows.flatMap((booking) => booking.client_id ? [booking.client_id] : []));
  const peopleRows = (people.data ?? []) as { id: string; name: string | null; created_at: string; joined_at: string | null; left_at: string | null }[];
  const heldPositionRows = (peoplePositions.data ?? []) as { person_id: string; position_id: string }[];
  const activePersonIds = new Set(
    peopleRows
      .filter((person) => person.joined_at !== null && person.left_at === null)
      .map((person) => person.id),
  );
  const clientRows = peopleRows.filter((person) => person.joined_at === null && clientIds.has(person.id));
  const acceptedByClient = new Map<string, number>();
  for (const booking of bookingRows) {
    if (booking.client_id && booking.accepted_at) acceptedByClient.set(booking.client_id, (acceptedByClient.get(booking.client_id) ?? 0) + 1);
  }
  const currentBookings = bookingRows.filter((booking) => !booking.declined_at && booking.turn !== 'done');
  const scheduledInRange = currentBookings.filter((booking) => inRange(booking.scheduled_for, range));
  const shootsNextSeven = currentBookings.filter((booking) => Boolean(booking.scheduled_for && booking.scheduled_for >= today && booking.scheduled_for <= nextSeven));
  const unstaffed = shootsNextSeven.filter((booking) => (booking.crew ?? []).length === 0).length;

  const activeNonDeclined = bookingRows.filter((booking) => booking.declined_at === null);
  const byStage: StageBreakdownItem[] = BOOKING_STAGES.map(({ value, label }) => ({
    stage: value,
    label,
    count: activeNonDeclined.filter((booking) => booking.stage === value).length,
  }));

  /*
   * Types of occasion, in the studio's own words grouped by occasionKey.
   * In the period means shoots scheduled inside it; upcoming means the
   * next thirty days from today, whichever period is selected.
   */
  /*
   * The clients behind an occasion type, in the order their shoots fall.
   * A type without its people is a statistic; a user scanning the dashboard
   * is deciding whose wedding to call about, not admiring a count.
   */
  const nameById = new Map(peopleRows.map((person) => [person.id, person.name]));
  const clientsOf = (rows: typeof bookingRows): string[] => {
    const names: string[] = [];
    for (const row of rows) {
      const name = row.client_id ? nameById.get(row.client_id) : null;
      if (name && !names.includes(name)) names.push(name);
    }
    return names;
  };
  const byOccasion = groupOccasions(scheduledInRange)
    .slice(0, 6)
    .map(({ key, label, count }) => ({
      label,
      count,
      clients: clientsOf(
        scheduledInRange
          .filter((booking) => occasionKeysOf(booking.occasions).includes(key))
          .sort((a, b) => (b.scheduled_for ?? '').localeCompare(a.scheduled_for ?? '')),
      ),
    }));
  const nextThirty = dateAt(today, 29);
  const soonBookings = currentBookings.filter((booking) =>
    Boolean(booking.scheduled_for && booking.scheduled_for >= today && booking.scheduled_for <= nextThirty));
  const upcomingOccasions = groupOccasions(soonBookings)
    .map((group) => ({
      label: group.label,
      count: group.count,
      nextOn: soonBookings
        .filter((booking) => occasionKeysOf(booking.occasions).includes(group.key))
        .map((booking) => booking.scheduled_for!)
        .sort()[0],
      clients: clientsOf(
        soonBookings
          .filter((booking) => occasionKeysOf(booking.occasions).includes(group.key))
          .sort((a, b) => (a.scheduled_for ?? '').localeCompare(b.scheduled_for ?? '')),
      ),
    }))
    .sort((a, b) => a.nextOn.localeCompare(b.nextOn) || b.count - a.count)
    .slice(0, 6);

  const galleryRows = (galleries.data ?? []) as { id: string; created_at: string; shared_at: string | null; expires_on: string | null }[];
  const selectionRows = (selections.data ?? []) as { id: string; due_on: string | null; submitted_at: string | null; kind: string }[];
  const invoiceRows = (invoices.data ?? []) as {
    number: number; issued_at: string; voided_at: string | null; currency: string;
    total_minor: number; deposit_minor: number | null; invoice_received_minor: number;
  }[];
  const receiptRows = (receipts.data ?? []) as unknown as {
    amount_minor: number; received_on: string; voided_at: string | null;
    invoice: { currency: string; voided_at: string | null } | null;
  }[];
  const orderRows = (orders.data ?? []) as unknown as {
    id: string; placed_at: string; paid_at: string | null; fulfilled_at: string | null; currency: string;
    discount_off: number | null; items: { unit_price: number; quantity: number }[] | null;
  }[];
  const packageRows = (packages.data ?? []) as { id: string; published_at: string | null }[];
  const deliverableRows = (deliverables.data ?? []) as { id: string; kind: 'digital' | 'physical' }[];
  const automationRows = (automations.data ?? []) as { id: string; active: boolean }[];
  const sendRows = (sends.data ?? []) as { id: string; sent_at: string }[];

  const orderTotalMinor = (order: (typeof orderRows)[number]) => orderOwed({
    lines: (order.items ?? []).map((item) => ({ unitPrice: item.unit_price, quantity: item.quantity })),
    discountOff: order.discount_off ?? 0,
  });

  const validPayments = receiptRows.filter((p) => !p.voided_at && !p.invoice?.voided_at && p.invoice);
  const paidOrders = orderRows.filter((order) => order.paid_at !== null);

  const invoiceReceivedInRange = validPayments
    .filter((p) => inRange(p.received_on, range))
    .map((p) => ({ currency: p.invoice!.currency, amount: p.amount_minor }));
  const storeReceivedInRange = paidOrders
    .filter((o) => inRange(o.paid_at, range))
    .map((o) => ({ currency: o.currency, amount: orderTotalMinor(o) }));

  const received = byCurrency(invoiceReceivedInRange);
  const storeReceived = byCurrency(storeReceivedInRange);
  const combinedReceived = byCurrency([...invoiceReceivedInRange, ...storeReceivedInRange]);

  const previousCombined = byCurrency([
    ...validPayments
      .filter((p) => inSpan(p.received_on, previousRange.from, previousRange.through))
      .map((p) => ({ currency: p.invoice!.currency, amount: p.amount_minor })),
    ...paidOrders
      .filter((o) => inSpan(o.paid_at, previousRange.from, previousRange.through))
      .map((o) => ({ currency: o.currency, amount: orderTotalMinor(o) })),
  ]);

  const currencyVolume = new Map<string, number>();
  for (const row of [...combinedReceived, ...invoiceRows.map((i) => ({ currency: i.currency, amount: i.total_minor }))]) {
    currencyVolume.set(row.currency, (currencyVolume.get(row.currency) ?? 0) + row.amount);
  }
  const primaryCurrency = [...currencyVolume.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'NGN';

  const currentPrimary = combinedReceived.find((c) => c.currency === primaryCurrency)?.amount ?? 0;
  const previousPrimary = previousCombined.find((c) => c.currency === primaryCurrency)?.amount ?? 0;

  const buckets = buildBuckets(range);
  const revenueSeries: RevenueBucket[] = buckets.map((bucket) => {
    const invoicesSum = validPayments
      .filter((p) => p.invoice!.currency === primaryCurrency && inSpan(p.received_on, bucket.from, bucket.through))
      .reduce((sum, p) => sum + p.amount_minor, 0);
    const storeSum = paidOrders
      .filter((o) => o.currency === primaryCurrency && inSpan(o.paid_at, bucket.from, bucket.through))
      .reduce((sum, o) => sum + orderTotalMinor(o), 0);
    return {
      key: bucket.key,
      label: bucket.label,
      invoices: invoicesSum,
      store: storeSum,
      total: invoicesSum + storeSum,
    };
  });

  const sparklines = {
    receipts: revenueSeries.map((b) => b.total),
    bookings: buckets.map((b) =>
      bookingRows.filter((row) => row.declined_at === null && inSpan(row.created_at, b.from, b.through)).length,
    ),
    orders: buckets.map((b) =>
      orderRows.filter((row) => inSpan(row.placed_at, b.from, b.through)).length,
    ),
  };

  const outstanding = byCurrency(invoiceRows.flatMap((invoice) => {
    if (invoice.voided_at) return [];
    const { balance } = invoiceBalance({
      totalMinor: invoice.total_minor, depositMinor: invoice.deposit_minor,
      receivedMinor: invoice.invoice_received_minor, voidedAt: invoice.voided_at,
    });
    return balance > 0 ? [{ currency: invoice.currency, amount: balance }] : [];
  }));
  const placed = orderRows.filter((order) => inRange(order.placed_at, range));
  const previousPlaced = orderRows.filter((order) => inSpan(order.placed_at, previousRange.from, previousRange.through)).length;
  const orderValue = byCurrency(placed.filter((order) => order.paid_at !== null).map((order) => ({
    currency: order.currency,
    amount: orderTotalMinor(order),
  })));

  const onToday = (value: string | null) => Boolean(value && value.slice(0, 10) === today);

  const todayReceipts = byCurrency([
    ...validPayments
      .filter((p) => onToday(p.received_on))
      .map((p) => ({ currency: p.invoice!.currency, amount: p.amount_minor })),
    ...paidOrders
      .filter((o) => onToday(o.paid_at))
      .map((o) => ({ currency: o.currency, amount: orderTotalMinor(o) })),
  ]);
  const ordersPaidToday = orderRows.filter((order) => onToday(order.paid_at));

  const activityRows = (events.data ?? []) as { id: string; at: string }[];
  const activity = Array.from({ length: 7 }, (_, index) => {
    const day = dateAt(activityFrom, index);
    return {
      label: shortWeekdayFmt.format(new Date(`${day}T00:00:00Z`)),
      value: activityRows.filter((event) => event.at.slice(0, 10) === day).length,
    };
  });

  return {
    range,
    primaryCurrency,
    bookings: {
      open: currentBookings.length,
      requests: bookingRows.filter((booking) => booking.requested_at && !booking.accepted_at && !booking.declined_at).length,
      scheduled: scheduledInRange.length,
      undated: currentBookings.filter((booking) => booking.accepted_at && !booking.scheduled_for).length,
      nextSeven: shootsNextSeven.length,
      unstaffed,
      createdInRange: bookingRows.filter((booking) => booking.declined_at === null && inRange(booking.created_at, range)).length,
      previousCreatedInRange: bookingRows.filter((booking) => booking.declined_at === null && inSpan(booking.created_at, previousRange.from, previousRange.through)).length,
      byStage,
      byOccasion,
      upcomingOccasions,
    },
    clients: {
      total: clientRows.length,
      new: clientRows.filter((client) => inRange(client.created_at, range)).length,
      repeat: clientRows.filter((client) => (acceptedByClient.get(client.id) ?? 0) > 1).length,
      awaiting: bookingRows.filter((booking) => booking.client_id && booking.requested_at && !booking.accepted_at && !booking.declined_at).length,
      newest: [...clientRows]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 3)
        .map((client) => ({ id: client.id, name: client.name, createdAt: client.created_at })),
    },
    today: {
      receipts: todayReceipts,
      shoots: currentBookings.filter((booking) => booking.scheduled_for === today).length,
      requests: bookingRows.filter((booking) => onToday(booking.requested_at) && !booking.accepted_at && !booking.declined_at).length,
      clientsAdded: clientRows.filter((client) => onToday(client.created_at)).length,
      ordersPlaced: orderRows.filter((order) => onToday(order.placed_at)).length,
      ordersPaid: ordersPaidToday.length,
      orderValue: byCurrency(ordersPaidToday.map((order) => ({
        currency: order.currency,
        amount: orderTotalMinor(order),
      }))),
      deadlines: selectionRows.filter((selection) => selection.submitted_at === null && selection.due_on === today).length
        + galleryRows.filter((gallery) => gallery.expires_on === today).length,
      galleriesShared: galleryRows.filter((gallery) => onToday(gallery.shared_at)).length,
      bookingsCreated: bookingRows.filter((booking) => booking.declined_at === null && onToday(booking.created_at)).length,
    },
    calendar: {
      shoots: scheduledInRange.length,
      deadlines: selectionRows.filter((selection) => selection.submitted_at === null && inRange(selection.due_on, range)).length
        + galleryRows.filter((gallery) => inRange(gallery.expires_on, range)).length,
      today: currentBookings.filter((booking) => booking.scheduled_for === today).length
        + selectionRows.filter((selection) => selection.submitted_at === null && selection.due_on === today).length
        + galleryRows.filter((gallery) => gallery.expires_on === today).length,
    },
    galleries: {
      total: galleryRows.length,
      published: galleryRows.filter((gallery) => gallery.shared_at !== null).length,
      drafts: galleryRows.filter((gallery) => gallery.shared_at === null).length,
      expiring: galleryRows.filter((gallery) => Boolean(gallery.expires_on && gallery.expires_on >= today && gallery.expires_on <= nextSeven)).length,
      selectionsDue: selectionRows.filter((selection) => selection.kind === 'selection' && selection.submitted_at === null && Boolean(selection.due_on && selection.due_on <= nextSeven)).length,
    },
    payments: {
      received,
      outstanding,
      issued: invoiceRows.filter((invoice) => !invoice.voided_at && inRange(invoice.issued_at, range)).length,
      open: invoiceRows.filter((invoice) => !invoice.voided_at && invoiceBalance({
        totalMinor: invoice.total_minor, depositMinor: invoice.deposit_minor,
        receivedMinor: invoice.invoice_received_minor, voidedAt: invoice.voided_at,
      }).balance > 0).length,
    },
    receiptsBreakdown: {
      invoices: received,
      store: storeReceived,
      combined: combinedReceived,
      previousCombined,
      deltaPct: deltaPercentage(currentPrimary, previousPrimary),
    },
    revenueSeries,
    sparklines,
    orders: {
      placed: placed.length,
      previousPlaced,
      paid: placed.filter((order) => order.paid_at !== null).length,
      unpaid: orderRows.filter((order) => order.paid_at === null && order.fulfilled_at === null).length,
      toFulfil: orderRows.filter((order) => order.paid_at !== null && order.fulfilled_at === null).length,
      value: orderValue,
    },
    store: { priceLists: priceLists.data?.length ?? 0, products: products.data?.length ?? 0, variants: variants.data?.length ?? 0 },
    packages: { total: packageRows.length, published: packageRows.filter((item) => item.published_at !== null).length, drafts: packageRows.filter((item) => item.published_at === null).length },
    deliverables: { total: deliverableRows.length, digital: deliverableRows.filter((item) => item.kind === 'digital').length, physical: deliverableRows.filter((item) => item.kind === 'physical').length },
    team: {
      active: peopleRows.filter((person) => person.joined_at !== null && person.left_at === null).length,
      roles: new Set(heldPositionRows
        .filter((row) => activePersonIds.has(row.person_id))
        .map((row) => row.position_id)).size,
      assigned: shootsNextSeven.reduce((total, booking) => total + (booking.crew ?? []).length, 0),
      unstaffed,
    },
    followUps: { active: automationRows.filter((rule) => rule.active).length, paused: automationRows.filter((rule) => !rule.active).length, sent: sendRows.filter((send) => inRange(send.sent_at, range)).length },
    activity,
  };
}
