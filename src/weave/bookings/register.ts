import {
  BOOKING_STAGES, groupOccasions, occasionKeysOf, sayOccasion, sayStage, sayTurn, sayWhen,
  type BookingListEntry, type BookingStage, type OccasionCount, type Turn,
} from './shape';

/**
 * The bookings register, read three ways.
 *
 * One loaded set of bookings; the agenda, the table and the board are three
 * readings of it. Everything here is pure — filtering, sorting, grouping and
 * counting — so the readings can be pinned by tests without a browser, and
 * the components only draw what these functions hand them.
 */

export type ScheduleView = 'all' | 'upcoming' | 'unscheduled' | 'past';
export type ScheduleBucket = 'upcoming' | 'unscheduled' | 'past';
export type RegisterSort = 'soonest' | 'latest' | 'client' | 'status' | 'recent';

export type RegisterFilters = {
  schedule: ScheduleView;
  /** Empty means every stage. */
  stages: BookingStage[];
  turn: Turn | 'all';
  /** Occasion keys (see occasionKey); the empty key is no occasion recorded. Empty means every type. */
  occasions: string[];
  /** Service domain ids, as configured in Settings. Empty means every domain, classified or not. */
  domains: string[];
  query: string;
  sort: RegisterSort;
  /** Which of a booking's dates the date filter reads. Scheduled is the work day. */
  dateField: DateField;
  dateRange: DateRangePreset;
  /** Custom range bounds as YYYY-MM-DD; empty is open on that side. Read only by the custom preset. */
  dateFrom: string;
  dateTo: string;
  /** Show only bookings with no date of the chosen kind. Overrides the range. */
  undatedOnly: boolean;
};

/** The dates a booking carries, named as the studio names them. */
export type DateField = 'scheduled' | 'occasion' | 'delivery' | 'any';

export const DATE_FIELDS: { value: DateField; label: string }[] = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'occasion', label: 'Occasion' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'any', label: 'Any date' },
];

/** A span of days the register can be narrowed to, relative to today. */
export type DateRangePreset =
  | 'all' | 'today' | 'tomorrow' | 'this-week' | 'next-7' | 'next-30' | 'this-month' | 'past-30' | 'custom';

export const DATE_RANGE_PRESETS: { value: DateRangePreset; label: string }[] = [
  { value: 'all', label: 'All dates' },
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'this-week', label: 'This week' },
  { value: 'next-7', label: 'Next 7 days' },
  { value: 'next-30', label: 'Next 30 days' },
  { value: 'this-month', label: 'This month' },
  { value: 'past-30', label: 'Past 30 days' },
  { value: 'custom', label: 'Custom' },
];

export const SCHEDULE_VIEWS: { value: ScheduleView; label: string }[] = [
  { value: 'all', label: 'All bookings' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'unscheduled', label: 'Unscheduled' },
  { value: 'past', label: 'Past' },
];

const monthHeading = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Where a booking sits against today. Undated is its own bucket, never past. */
export function scheduleOf(booking: BookingListEntry, today: string): ScheduleBucket {
  if (!booking.on) return 'unscheduled';
  return booking.on >= today ? 'upcoming' : 'past';
}

/** The day `delta` days from a YYYY-MM-DD day, computed in UTC so the answer never moves with the clock. */
export function shiftDay(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/**
 * The inclusive span a preset stands for. `null` on a side is open. This week
 * runs Monday to Sunday: the studio's own week, the one its opening hours
 * are written in.
 */
export function dateBounds(
  preset: DateRangePreset,
  today: string,
  dateFrom = '',
  dateTo = '',
): { from: string | null; to: string | null } {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'tomorrow': {
      const day = shiftDay(today, 1);
      return { from: day, to: day };
    }
    case 'this-week': {
      const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
      const from = shiftDay(today, -((dow + 6) % 7));
      return { from, to: shiftDay(from, 6) };
    }
    case 'next-7':
      return { from: today, to: shiftDay(today, 6) };
    case 'next-30':
      return { from: today, to: shiftDay(today, 29) };
    case 'past-30':
      return { from: shiftDay(today, -29), to: today };
    case 'this-month': {
      const first = `${today.slice(0, 7)}-01`;
      const last = new Date(`${first}T00:00:00Z`);
      last.setUTCMonth(last.getUTCMonth() + 1, 0);
      return { from: first, to: last.toISOString().slice(0, 10) };
    }
    case 'custom': {
      const from = dateFrom || null;
      const to = dateTo || null;
      /* A backwards range means the same span read the other way round. */
      return from && to && from > to ? { from: to, to: from } : { from, to };
    }
    case 'all':
    default:
      return { from: null, to: null };
  }
}

/** Every day a booking carries under one field. Any date is the union of the three. */
export function bookingDates(booking: BookingListEntry, field: DateField): string[] {
  if (field === 'occasion') {
    return booking.occasions.flatMap(({ occasionOn }) => occasionOn ? [occasionOn] : []);
  }
  if (field === 'delivery') return booking.deliveryDate ? [booking.deliveryDate] : [];
  if (field === 'any') {
    return [
      ...(booking.on ? [booking.on] : []),
      ...booking.occasions.flatMap(({ occasionOn }) => occasionOn ? [occasionOn] : []),
      ...(booking.deliveryDate ? [booking.deliveryDate] : []),
    ];
  }
  return booking.on ? [booking.on] : [];
}

/** The soonest day a booking carries under one field, or null when it carries none. */
export function earliestBookingDate(booking: BookingListEntry, field: DateField): string | null {
  const dates = bookingDates(booking, field);
  return dates.length ? [...dates].sort()[0] : null;
}

function withinBounds(day: string, from: string | null, to: string | null): boolean {
  return (from === null || day >= from) && (to === null || day <= to);
}

/**
 * Whether a booking's dates meet the date filter. Undated-only reads the
 * absence itself: no date of the chosen kind at all. A range reads any one
 * of the booking's days landing inside it.
 */
export function matchesDateFilter(booking: BookingListEntry, filters: RegisterFilters, today: string): boolean {
  const dates = bookingDates(booking, filters.dateField);
  if (filters.undatedOnly) return dates.length === 0;
  if (filters.dateRange === 'all') return true;
  const { from, to } = dateBounds(filters.dateRange, today, filters.dateFrom, filters.dateTo);
  return dates.some((day) => withinBounds(day, from, to));
}

export type BookingDateFact = { field: DateField; label: string };

/**
 * A booking's dates, each said as the studio said it, for a row to state
 * structurally: the work day, each occasion day that differs from it in the
 * studio's own words, and the promised delivery day when one was made.
 */
export function bookingDateFacts(booking: BookingListEntry): BookingDateFact[] {
  const facts: BookingDateFact[] = [{ field: 'scheduled', label: sayWhen(booking.on, booking.at) }];
  for (const { occasion, occasionOn } of booking.occasions) {
    if (!occasionOn || occasionOn === booking.on) continue;
    const day = sayWhen(occasionOn, null);
    facts.push({ field: 'occasion', label: occasion ? `${occasion}, ${day}` : day });
  }
  if (booking.deliveryDate) {
    facts.push({ field: 'delivery', label: `Delivery ${sayWhen(booking.deliveryDate, null)}` });
  }
  return facts;
}

const sectionRank = (bucket: ScheduleBucket): number =>
  bucket === 'upcoming' ? 0 : bucket === 'unscheduled' ? 1 : 2;

/** Every term must land somewhere: client, occasion, notes, status word, turn word, domain words. */
export function matchesSearch(booking: BookingListEntry, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [
    booking.clientName, ...booking.occasions.flatMap(({ occasion, occasionOn }) => [occasion, occasionOn]), booking.wants,
    sayStage(booking.stage), booking.stage,
    sayTurn(booking.turn), booking.turn,
    ...booking.domainNames, booking.serviceCategoryName, booking.deliveryDate,
    booking.outfits, booking.picturesTotal,
  ].filter(Boolean).join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

type Facet = 'schedule' | 'stages' | 'turn' | 'occasions' | 'domains' | 'dates';

/**
 * The bookings the filters allow. `omit` drops one facet, which is how the
 * counts beside the other facets stay honest: the number beside a stage is
 * what that stage would hold with every other active filter applied.
 */
export function filterBookings(
  bookings: BookingListEntry[],
  filters: RegisterFilters,
  today: string,
  omit?: Facet,
): BookingListEntry[] {
  return bookings.filter((booking) => {
    if (omit !== 'schedule' && filters.schedule !== 'all' && scheduleOf(booking, today) !== filters.schedule) return false;
    if (omit !== 'stages' && filters.stages.length > 0 && !filters.stages.includes(booking.stage)) return false;
    if (omit !== 'turn' && filters.turn !== 'all' && booking.turn !== filters.turn) return false;
    if (omit !== 'occasions' && filters.occasions.length > 0 && !occasionKeysOf(booking.occasions).some((key) => filters.occasions.includes(key))) return false;
    if (omit !== 'domains' && filters.domains.length > 0 && !booking.domainIds.some((id) => filters.domains.includes(id))) return false;
    if (omit !== 'dates' && !matchesDateFilter(booking, filters, today)) return false;
    return matchesSearch(booking, filters.query);
  });
}

export function hasActiveFilters(filters: RegisterFilters): boolean {
  return filters.schedule !== 'all' || filters.stages.length > 0 || filters.turn !== 'all'
    || filters.occasions.length > 0 || filters.domains.length > 0 || filters.query.trim() !== ''
    || filters.dateRange !== 'all' || filters.dateFrom !== '' || filters.dateTo !== '' || filters.undatedOnly;
}

export type FacetCounts = {
  schedule: Record<ScheduleView, number>;
  stages: Record<BookingStage, number>;
  turns: Record<Turn, number>;
  occasions: Record<string, number>;
  domains: Record<string, number>;
  /** Bookings per date preset, on the chosen date field, every other filter applied. */
  dates: Record<DateRangePreset, number>;
  /** Bookings carrying no date of the chosen kind, every other filter applied. */
  undated: number;
};

export function facetCounts(
  bookings: BookingListEntry[],
  filters: RegisterFilters,
  today: string,
): FacetCounts {
  const scheduleBase = filterBookings(bookings, filters, today, 'schedule');
  const stageBase = filterBookings(bookings, filters, today, 'stages');
  const turnBase = filterBookings(bookings, filters, today, 'turn');
  const occasionBase = filterBookings(bookings, filters, today, 'occasions');
  const domainBase = filterBookings(bookings, filters, today, 'domains');
  const dateBase = filterBookings(bookings, filters, today, 'dates');

  const schedule: Record<ScheduleView, number> = {
    all: scheduleBase.length,
    upcoming: scheduleBase.filter((b) => scheduleOf(b, today) === 'upcoming').length,
    unscheduled: scheduleBase.filter((b) => scheduleOf(b, today) === 'unscheduled').length,
    past: scheduleBase.filter((b) => scheduleOf(b, today) === 'past').length,
  };
  const stages = Object.fromEntries(
    BOOKING_STAGES.map(({ value }) => [value, stageBase.filter((b) => b.stage === value).length]),
  ) as Record<BookingStage, number>;
  const turns = Object.fromEntries(
    (['us', 'them', 'scheduled', 'done'] as Turn[]).map(
      (value) => [value, turnBase.filter((b) => b.turn === value).length],
    ),
  ) as Record<Turn, number>;
  const occasions = Object.fromEntries(
    occasionFacetsFrom(occasionBase, [], Number.POSITIVE_INFINITY).map((f) => [f.key, f.count]),
  ) as Record<string, number>;
  const domains: Record<string, number> = {};
  for (const booking of domainBase) {
    for (const id of booking.domainIds) domains[id] = (domains[id] ?? 0) + 1;
  }

  const dates = Object.fromEntries(
    DATE_RANGE_PRESETS.map(({ value }) => {
      if (value === 'all') return [value, dateBase.length];
      const { from, to } = dateBounds(value, today, filters.dateFrom, filters.dateTo);
      return [value, dateBase.filter((b) => bookingDates(b, filters.dateField).some((day) => withinBounds(day, from, to))).length];
    }),
  ) as Record<DateRangePreset, number>;
  const undated = dateBase.filter((b) => bookingDates(b, filters.dateField).length === 0).length;

  return { schedule, stages, turns, occasions, domains, dates, undated };
}

/**
 * The domains worth a chip: those present in the set the other filters
 * allow, most-booked first, with any selected domain kept even below the cut.
 * Names ride on the bookings themselves (domainIds/domainNames in step), so
 * a domain deactivated in Settings still reads on the work it classified.
 */
export function domainFacets(
  bookings: BookingListEntry[],
  filters: RegisterFilters,
  today: string,
  limit = 8,
): { key: string; label: string; count: number }[] {
  const base = filterBookings(bookings, filters, today, 'domains');
  const names = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const booking of base) {
    booking.domainIds.forEach((id, i) => {
      counts.set(id, (counts.get(id) ?? 0) + 1);
      if (!names.has(id) && booking.domainNames[i]) names.set(id, booking.domainNames[i]);
    });
  }
  const all = [...counts.entries()]
    .map(([key, count]) => ({ key, label: names.get(key) ?? 'Unknown domain', count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const chosen = new Set(filters.domains);
  const top = all.slice(0, limit);
  const extra = all.filter((f) => chosen.has(f.key) && !top.some((t) => t.key === f.key));
  return [...top, ...extra];
}

/** Facets for one counted base set: the types present, plus the absence when there is one. */
function occasionFacetsFrom(base: BookingListEntry[], selected: string[], limit: number): OccasionCount[] {
  const typed = groupOccasions(base);
  const none = base.filter((b) => occasionKeysOf(b.occasions).includes('')).length;
  const all = none > 0
    ? [...typed, { key: '', label: 'No occasion given', count: none }].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    : typed;
  const chosen = new Set(selected);
  const top = all.slice(0, limit);
  const extra = all.filter((f) => chosen.has(f.key) && !top.some((t) => t.key === f.key));
  return [...top, ...extra];
}

/**
 * The occasion types worth a chip: the most-booked types in the set the
 * other filters allow, with any selected type kept even below the cut.
 */
export function occasionFacets(
  bookings: BookingListEntry[],
  filters: RegisterFilters,
  today: string,
  limit = 8,
): OccasionCount[] {
  const base = filterBookings(bookings, filters, today, 'occasions');
  return occasionFacetsFrom(base, filters.occasions, limit);
}

/** The occasion types ahead in the next thirty days, most imminent first. */
export function upcomingOccasions(
  bookings: BookingListEntry[],
  today: string,
  withinDays = 30,
): { label: string; count: number; nextOn: string }[] {
  const through = new Date(`${today}T00:00:00Z`);
  through.setUTCDate(through.getUTCDate() + withinDays - 1);
  const throughDay = through.toISOString().slice(0, 10);
  const soon = bookings.filter((b) => b.on && b.on >= today && b.on <= throughDay);
  return groupOccasions(soon)
    .map((group) => ({
      label: group.label,
      count: group.count,
      nextOn: soon.filter((b) => occasionKeysOf(b.occasions).includes(group.key)).map((b) => b.on!).sort()[0],
    }))
    .sort((a, b) => a.nextOn.localeCompare(b.nextOn) || b.count - a.count);
}

function compareDay(a: BookingListEntry, b: BookingListEntry, direction: 1 | -1): number {
  if (a.on === null && b.on === null) return 0;
  if (a.on === null) return 1;
  if (b.on === null) return -1;
  return direction * a.on.localeCompare(b.on);
}

function compareTime(a: BookingListEntry, b: BookingListEntry, direction: 1 | -1): number {
  if (a.at === null && b.at === null) return 0;
  if (a.at === null) return 1;
  if (b.at === null) return -1;
  return direction * a.at.localeCompare(b.at);
}

const stageRank = (stage: BookingStage): number =>
  BOOKING_STAGES.findIndex((s) => s.value === stage);

function compareFieldDay(a: BookingListEntry, b: BookingListEntry, direction: 1 | -1, field: DateField): number {
  const dayA = earliestBookingDate(a, field);
  const dayB = earliestBookingDate(b, field);
  if (dayA === null && dayB === null) return 0;
  if (dayA === null) return 1;
  if (dayB === null) return -1;
  return direction * dayA.localeCompare(dayB);
}

/**
 * One sort, applied wherever rows are ordered. Undated bookings and unset
 * times fall last in either direction — direction reverses the day, never
 * promotes an absence to the top. The day sorts read the chosen date field:
 * soonest by delivery promises is soonest by delivery, not by shoot day.
 */
export function compareBookings(
  a: BookingListEntry, b: BookingListEntry, sort: RegisterSort, field: DateField = 'scheduled',
): number {
  switch (sort) {
    case 'latest':
      return compareFieldDay(a, b, -1, field) || compareDay(a, b, -1) || compareTime(a, b, -1);
    case 'client':
      return (a.clientName ?? '').localeCompare(b.clientName ?? '') || compareDay(a, b, 1) || compareTime(a, b, 1);
    case 'status':
      return stageRank(a.stage) - stageRank(b.stage) || compareDay(a, b, 1) || compareTime(a, b, 1);
    case 'recent':
      return b.createdAt.localeCompare(a.createdAt) || compareDay(a, b, 1) || compareTime(a, b, 1);
    case 'soonest':
    default:
      return compareFieldDay(a, b, 1, field) || compareDay(a, b, 1) || compareTime(a, b, 1);
  }
}

/** Plain sorted copy, no section order — what a board column wants. */
export function sortBy(bookings: BookingListEntry[], sort: RegisterSort, field: DateField = 'scheduled'): BookingListEntry[] {
  return [...bookings].sort((a, b) => compareBookings(a, b, sort, field));
}

/**
 * Section order first — upcoming, no date set, past — then the chosen sort
 * within the section. A sort rearranges the diary; it never drags finished
 * work to the top of the page. In the past section the day sorts run the
 * other way: nearest first in either reading, so the work just finished
 * stays at the head of its section rather than the oldest work.
 */
export function orderBookings(
  bookings: BookingListEntry[],
  sort: RegisterSort,
  today: string,
  field: DateField = 'scheduled',
): BookingListEntry[] {
  /*
   * Sections are a scheduled-day reading. Reading another date field, the
   * chosen sort is the whole order — a delivery promise ahead must not sink
   * because the shoot behind it is past.
   */
  if (field !== 'scheduled') return sortBy(bookings, sort, field);
  return [...bookings].sort((a, b) => {
    const bucket = scheduleOf(a, today);
    const rankDiff = sectionRank(bucket) - sectionRank(scheduleOf(b, today));
    if (rankDiff !== 0) return rankDiff;
    const inner: RegisterSort = bucket === 'past' && sort === 'soonest' ? 'latest'
      : bucket === 'past' && sort === 'latest' ? 'soonest'
      : sort;
    return compareBookings(a, b, inner, field);
  });
}

export function applyRegisterFilters(
  bookings: BookingListEntry[],
  filters: RegisterFilters,
  today: string,
): BookingListEntry[] {
  return orderBookings(filterBookings(bookings, filters, today), filters.sort, today, filters.dateField);
}

export type AgendaDay = { on: string | null; bookings: BookingListEntry[] };
export type AgendaMonth = {
  key: string;
  label: string;
  past: boolean;
  unscheduled: boolean;
  days: AgendaDay[];
};

/**
 * Months holding days holding bookings, in the order the bookings arrive.
 * The date is stated once per day, in the day's heading; rows below it carry
 * only their time. Undated bookings form one month of their own.
 */
export function groupAgenda(bookings: BookingListEntry[], today: string): AgendaMonth[] {
  const months = new Map<string, AgendaMonth & { byDay: Map<string, AgendaDay> }>();

  for (const booking of bookings) {
    const past = !!booking.on && booking.on < today;
    const monthKey = booking.on ? `${past ? 'past' : 'upcoming'}-${booking.on.slice(0, 7)}` : 'unscheduled';
    let month = months.get(monthKey);
    if (!month) {
      month = {
        key: monthKey,
        label: booking.on
          ? monthHeading.format(new Date(`${booking.on.slice(0, 7)}-01T00:00:00Z`))
          : 'No date set',
        past,
        unscheduled: !booking.on,
        days: [],
        byDay: new Map(),
      };
      months.set(monthKey, month);
    }

    const dayKey = booking.on ?? 'none';
    let day = month.byDay.get(dayKey);
    if (!day) {
      day = { on: booking.on, bookings: [] };
      month.byDay.set(dayKey, day);
      month.days.push(day);
    }
    day.bookings.push(booking);
  }

  return Array.from(months.values(), (month) => ({
    key: month.key, label: month.label, past: month.past, unscheduled: month.unscheduled, days: month.days,
  }));
}

export type BoardColumn = { stage: BookingStage; label: string; bookings: BookingListEntry[] };

/** The six stages, in production order, each holding its bookings sorted. */
export function boardColumns(bookings: BookingListEntry[], sort: RegisterSort, field: DateField = 'scheduled'): BoardColumn[] {
  const sorted = sortBy(bookings, sort, field);
  return BOOKING_STAGES.map(({ value, label }) => ({
    stage: value,
    label,
    bookings: sorted.filter((b) => b.stage === value),
  }));
}

/** What the booking is for, with each occasion's own day when it differs from the work day. */
export function occasionText(booking: BookingListEntry): string {
  return sayOccasion(booking.occasions, booking.on)
    ?? booking.wants ?? 'No occasion given';
}

/**
 * Whose move it is, said only when a move is actually owed. Scheduled work
 * and finished work are the ordinary case, and the ordinary case is silent.
 */
export function turnMarker(booking: BookingListEntry): string | null {
  return booking.turn === 'us' || booking.turn === 'them' ? sayTurn(booking.turn) : null;
}
