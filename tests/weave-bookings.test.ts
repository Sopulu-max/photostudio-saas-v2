import { describe, it, expect } from 'vitest';
import {
  groupOccasions, occasionKey, sayTurn, type BookingListEntry,
} from '@/weave/bookings/shape';
import { bookingFormBlockOrder } from '@/weave/bookings/formShape';
import { captureBookingFormResponse, validFormDesign } from '@/weave/bookings/formValidation';
import {
  applyRegisterFilters, boardColumns, bookingDateFacts, bookingDates, dateBounds, domainFacets, facetCounts,
  filterBookings, groupAgenda,
  hasActiveFilters, matchesDateFilter, matchesSearch, occasionFacets, occasionText, orderBookings,
  scheduleOf, shiftDay, turnMarker, upcomingOccasions,
  type RegisterFilters,
} from '@/weave/bookings/register';

/**
 * The register's readings, pinned without a browser.
 *
 * The agenda, table and board are drawings of these functions, so what is
 * worth pinning is the arithmetic: one date per day, counts composed with
 * the other facets applied, and sections that a sort cannot drag around.
 */
const today = '2026-12-12';

const occ = (occasion: string | null, occasionOn: string | null = null) => [{ occasion, occasionOn }];

const booking = (over: Partial<BookingListEntry> = {}): BookingListEntry => ({
  id: 'x', wants: null, clientName: 'Adaeze Okafor', turn: 'scheduled', stage: 'booked',
  occasions: occ('Wedding'), on: '2026-12-13', at: '10:00:00',
  avatarUrl: null, createdAt: '2026-12-01T00:00:00Z',
  domainIds: [], domainNames: [], serviceCategoryId: null, serviceCategoryName: null,
  deliveryDate: null, outfits: null, picturesTotal: null,
  ...over,
});

const filters = (over: Partial<RegisterFilters> = {}): RegisterFilters => ({
  schedule: 'all', stages: [], turn: 'all', occasions: [], domains: [], query: '', sort: 'soonest',
  dateField: 'scheduled', dateRange: 'all', dateFrom: '', dateTo: '', undatedOnly: false, ...over,
});

describe('sayTurn', () => {
  it('names whose move it is in studio words', () => {
    expect(sayTurn('us')).toBe('Studio');
    expect(sayTurn('them')).toBe('Client');
    expect(sayTurn('scheduled')).toBe('Scheduled');
    expect(sayTurn('done')).toBe('Done');
  });
});

describe('occasion types', () => {
  it('merges spellings of the same occasion, keeping the most-used one', () => {
    expect(occasionKey('  Wedding  ')).toBe('wedding');
    expect(occasionKey(null)).toBe('');
    const groups = groupOccasions([
      { occasions: occ('Wedding') }, { occasions: occ('wedding') }, { occasions: occ('Wedding') },
      { occasions: occ('Birthday') }, { occasions: occ(null) }, { occasions: occ('  ') },
    ]);
    expect(groups).toEqual([
      { key: 'wedding', label: 'Wedding', count: 3 },
      { key: 'birthday', label: 'Birthday', count: 1 },
    ]);
  });

  it('filters by occasion type, composed with the other facets', () => {
    const rows = [
      booking({ id: 'a', occasions: occ('Wedding'), stage: 'booked' }),
      booking({ id: 'b', occasions: occ('wedding'), stage: 'editing' }),
      booking({ id: 'c', occasions: occ('Birthday'), stage: 'booked' }),
      booking({ id: 'd', occasions: occ(null), stage: 'booked' }),
    ];
    const got = filterBookings(rows, filters({ occasions: ['wedding'], stages: ['booked'] }), today);
    expect(got.map((r) => r.id)).toEqual(['a']);

    const counts = facetCounts(rows, filters({ occasions: ['wedding'] }), today);
    expect(counts.occasions.wedding).toBe(2);
    expect(counts.occasions.birthday).toBe(1);
    expect(counts.occasions['']).toBe(1);
  });

  it('keeps a selected occasion below the chip cut', () => {
    const rows = Array.from({ length: 10 }, (_, i) => i)
      .flatMap((i) => [
        booking({ id: `r${i}a`, occasions: occ(`Type ${i}`) }),
        booking({ id: `r${i}b`, occasions: occ(`Type ${i}`) }),
      ]);
    rows.push(booking({ id: 'rare', occasions: occ('Rare') }));
    const facets = occasionFacets(rows, filters({ occasions: ['rare'] }), today, 8);
    expect(facets).toHaveLength(9);
    expect(facets[facets.length - 1]).toMatchObject({ key: 'rare', label: 'Rare' });
  });

  it('names the occasion types coming up in the next thirty days', () => {
    const rows = [
      booking({ id: 'a', occasions: occ('Wedding'), on: '2026-12-20' }),
      booking({ id: 'b', occasions: occ('Birthday'), on: '2026-12-15' }),
      booking({ id: 'c', occasions: occ('Wedding'), on: '2026-12-18' }),
      booking({ id: 'd', occasions: occ('Portrait'), on: '2027-02-01' }),
      booking({ id: 'e', occasions: occ('Wedding'), on: '2026-12-01' }),
    ];
    expect(upcomingOccasions(rows, today)).toEqual([
      { label: 'Birthday', count: 1, nextOn: '2026-12-15' },
      { label: 'Wedding', count: 2, nextOn: '2026-12-18' },
    ]);
  });
});

describe('scheduleOf', () => {
  it('puts today with the upcoming', () => {
    expect(scheduleOf(booking({ on: today }), today)).toBe('upcoming');
  });
  it('puts yesterday behind', () => {
    expect(scheduleOf(booking({ on: '2026-12-11' }), today)).toBe('past');
  });
  it('keeps undated apart from both', () => {
    expect(scheduleOf(booking({ on: null, at: null }), today)).toBe('unscheduled');
  });
});

describe('matchesSearch', () => {
  const b = booking({ stage: 'editing', turn: 'us', wants: 'Retouch the album' });

  it('finds a client word', () => {
    expect(matchesSearch(b, 'adaeze')).toBe(true);
  });
  it('finds the status word', () => {
    expect(matchesSearch(b, 'editing')).toBe(true);
  });
  it('finds the turn word', () => {
    expect(matchesSearch(b, 'studio')).toBe(true);
  });
  it('finds a word in the notes', () => {
    expect(matchesSearch(b, 'album')).toBe(true);
  });
  it('needs every term to land', () => {
    expect(matchesSearch(b, 'adaeze album')).toBe(true);
    expect(matchesSearch(b, 'adaeze missing')).toBe(false);
  });
  it('an empty query matches everything', () => {
    expect(matchesSearch(b, '  ')).toBe(true);
  });
});

describe('filterBookings', () => {
  const rows = [
    booking({ id: 'a', stage: 'booked', turn: 'us', on: '2026-12-20' }),
    booking({ id: 'b', stage: 'editing', turn: 'them', on: '2026-12-21' }),
    booking({ id: 'c', stage: 'booked', turn: 'us', on: '2026-12-01' }),
    booking({ id: 'd', stage: 'selected', turn: 'scheduled', on: null, at: null }),
  ];

  it('composes schedule, stage, turn and search', () => {
    const got = filterBookings(rows, filters({ schedule: 'upcoming', stages: ['booked', 'editing'], turn: 'us' }), today);
    expect(got.map((r) => r.id)).toEqual(['a']);
  });

  it('an empty stage list means every stage', () => {
    expect(filterBookings(rows, filters(), today)).toHaveLength(4);
  });

  it('multiple stages are a set, not a sequence', () => {
    const got = filterBookings(rows, filters({ stages: ['editing', 'selected'] }), today);
    expect(got.map((r) => r.id)).toEqual(['b', 'd']);
  });
});

describe('facetCounts', () => {
  const rows = [
    booking({ id: 'a', stage: 'booked', turn: 'us', on: '2026-12-20' }),
    booking({ id: 'b', stage: 'editing', turn: 'them', on: '2026-12-21' }),
    booking({ id: 'c', stage: 'booked', turn: 'us', on: '2026-12-01' }),
    booking({ id: 'd', stage: 'selected', turn: 'scheduled', on: null, at: null }),
  ];

  it('counts each facet with the others applied', () => {
    const counts = facetCounts(rows, filters({ schedule: 'upcoming', turn: 'us' }), today);

    /* Stage counts see schedule + turn: only 'a' is both upcoming and Studio. */
    expect(counts.stages.booked).toBe(1);
    expect(counts.stages.editing).toBe(0);

    /* Schedule counts see turn: Studio holds one ahead and one behind. */
    expect(counts.schedule).toEqual({ all: 2, upcoming: 1, unscheduled: 0, past: 1 });

    /* Turn counts see schedule: upcoming holds one Studio and one Client. */
    expect(counts.turns.us).toBe(1);
    expect(counts.turns.them).toBe(1);
    expect(counts.turns.scheduled).toBe(0);
    expect(counts.turns.done).toBe(0);
  });

  it('carries every stage and turn, zero where nothing stands', () => {
    const counts = facetCounts([], filters(), today);
    expect(Object.keys(counts.stages)).toHaveLength(6);
    expect(Object.keys(counts.turns)).toHaveLength(4);
    expect(counts.schedule.all).toBe(0);
  });
});

describe('orderBookings', () => {
  it('keeps upcoming, undated, past in that order under a client sort', () => {
    const rows = [
      booking({ id: 'past-cid', clientName: 'Cid', on: '2026-11-01' }),
      booking({ id: 'up-zed', clientName: 'Zed', on: '2026-12-20' }),
      booking({ id: 'undated-bob', clientName: 'Bob', on: null, at: null }),
      booking({ id: 'up-ann', clientName: 'Ann', on: '2026-12-13' }),
      booking({ id: 'past-yan', clientName: 'Yan', on: '2026-12-01' }),
    ];
    const got = orderBookings(rows, 'client', today).map((r) => r.id);
    expect(got).toEqual(['up-ann', 'up-zed', 'undated-bob', 'past-cid', 'past-yan']);
  });

  it('soonest puts the nearest past work first in its section', () => {
    const rows = [
      booking({ id: 'old', on: '2026-11-01' }),
      booking({ id: 'recent', on: '2026-12-10' }),
      booking({ id: 'next', on: '2026-12-13' }),
    ];
    expect(orderBookings(rows, 'soonest', today).map((r) => r.id)).toEqual(['next', 'recent', 'old']);
  });

  it('soonest orders times within a day, unset time last', () => {
    const rows = [
      booking({ id: 'unset', on: '2026-12-13', at: null }),
      booking({ id: 'late', on: '2026-12-13', at: '15:00:00' }),
      booking({ id: 'early', on: '2026-12-13', at: '09:00:00' }),
    ];
    expect(orderBookings(rows, 'soonest', today).map((r) => r.id)).toEqual(['early', 'late', 'unset']);
  });

  it('recent orders by when the booking was taken', () => {
    const rows = [
      booking({ id: 'older', createdAt: '2026-11-01T00:00:00Z' }),
      booking({ id: 'newer', createdAt: '2026-12-05T00:00:00Z' }),
    ];
    expect(orderBookings(rows, 'recent', today).map((r) => r.id)).toEqual(['newer', 'older']);
  });
});

describe('groupAgenda', () => {
  it('states the date once for a whole day', () => {
    const rows = [
      booking({ id: 'a', on: '2026-12-13', at: '09:00:00' }),
      booking({ id: 'b', on: '2026-12-13', at: '14:00:00' }),
      booking({ id: 'c', on: '2026-12-14', at: '10:00:00' }),
    ];
    const months = groupAgenda(orderBookings(rows, 'soonest', today), today);
    expect(months).toHaveLength(1);
    expect(months[0].label).toBe('December 2026');
    expect(months[0].days.map((d) => d.on)).toEqual(['2026-12-13', '2026-12-14']);
    expect(months[0].days[0].bookings.map((b) => b.id)).toEqual(['a', 'b']);
  });

  it('gives undated bookings a month of their own', () => {
    const rows = [booking({ id: 'a', on: null, at: null })];
    const months = groupAgenda(rows, today);
    expect(months[0].unscheduled).toBe(true);
    expect(months[0].label).toBe('No date set');
    expect(months[0].days[0].on).toBeNull();
  });

  it('marks past months as past', () => {
    const rows = [booking({ id: 'a', on: '2026-11-20' })];
    expect(groupAgenda(rows, today)[0].past).toBe(true);
  });
});

describe('boardColumns', () => {
  it('holds the six stages in production order, empty ones included', () => {
    const rows = [
      booking({ id: 'a', stage: 'editing', on: '2026-12-20' }),
      booking({ id: 'b', stage: 'editing', on: '2026-12-13' }),
      booking({ id: 'c', stage: 'delivered', on: '2026-12-01' }),
    ];
    const columns = boardColumns(rows, 'soonest');
    expect(columns.map((c) => c.stage)).toEqual(['enquiry', 'booked', 'selected', 'editing', 'completed', 'delivered']);
    expect(columns.find((c) => c.stage === 'editing')!.bookings.map((b) => b.id)).toEqual(['b', 'a']);
    expect(columns.find((c) => c.stage === 'enquiry')!.bookings).toEqual([]);
  });
});

describe('several occasions on one booking', () => {
  it('counts a booking once per type, for every type it is for', () => {
    const multi = booking({
      occasions: [
        { occasion: 'Engagement', occasionOn: '2026-12-02' },
        { occasion: 'Wedding', occasionOn: '2026-12-20' },
        { occasion: 'wedding', occasionOn: '2026-12-21' },
      ],
    });
    expect(groupOccasions([multi])).toEqual([
      { key: 'engagement', label: 'Engagement', count: 1 },
      { key: 'wedding', label: 'Wedding', count: 1 },
    ]);
    const got = filterBookings([multi], filters({ occasions: ['wedding'] }), today);
    expect(got.map((r) => r.id)).toEqual(['x']);
    expect(matchesSearch(multi, 'engagement wedding')).toBe(true);
  });

  it('says each occasion with its own day, in entered order', () => {
    expect(occasionText(booking({
      occasions: [
        { occasion: 'Engagement', occasionOn: '2026-12-02' },
        { occasion: 'Wedding', occasionOn: '2026-12-20' },
      ],
      on: '2026-12-13',
    }))).toBe('Engagement, 2 Dec 2026 · Wedding, 20 Dec 2026');
  });
});

describe('occasionText', () => {
  it('adds the occasion day only when it differs from the shoot day', () => {
    expect(occasionText(booking({ occasions: occ('Wedding', '2026-12-20'), on: '2026-12-13' })))
      .toBe('Wedding, 20 Dec 2026');
    expect(occasionText(booking({ occasions: occ('Wedding', '2026-12-13'), on: '2026-12-13' })))
      .toBe('Wedding');
  });
  it('falls back to the notes, then states the absence', () => {
    expect(occasionText(booking({ occasions: occ(null), wants: 'Family portraits' }))).toBe('Family portraits');
    expect(occasionText(booking({ occasions: [], wants: null }))).toBe('No occasion given');
  });
});

describe('turnMarker', () => {
  it('speaks only when a move is owed', () => {
    expect(turnMarker(booking({ turn: 'us' }))).toBe('Studio');
    expect(turnMarker(booking({ turn: 'them' }))).toBe('Client');
    expect(turnMarker(booking({ turn: 'scheduled' }))).toBeNull();
    expect(turnMarker(booking({ turn: 'done' }))).toBeNull();
  });
});

describe('hasActiveFilters', () => {
  it('knows when the clear action earns its place', () => {
    expect(hasActiveFilters(filters())).toBe(false);
    expect(hasActiveFilters(filters({ sort: 'client' }))).toBe(false);
    expect(hasActiveFilters(filters({ stages: ['booked'] }))).toBe(true);
    expect(hasActiveFilters(filters({ query: 'ada' }))).toBe(true);
  });
});

describe('applyRegisterFilters', () => {
  it('filters then orders as one reading', () => {
    const rows = [
      booking({ id: 'a', stage: 'editing', on: '2026-12-20' }),
      booking({ id: 'b', stage: 'booked', on: '2026-12-13' }),
      booking({ id: 'c', stage: 'editing', on: '2026-12-15' }),
    ];
    const got = applyRegisterFilters(rows, filters({ stages: ['editing'] }), today);
    expect(got.map((r) => r.id)).toEqual(['c', 'a']);
  });
});

describe('service domains', () => {
  const photo = { domainIds: ['photo'], domainNames: ['Photography'] };
  const both = {
    domainIds: ['photo', 'film'], domainNames: ['Photography', 'Videography'],
    serviceCategoryId: 'weddings', serviceCategoryName: 'Weddings',
  };
  const plain = booking({ id: 'plain' });
  const rows = [
    booking({ id: 'p', ...photo }),
    booking({ id: 'b', ...both }),
    plain,
  ];

  it('filters to one domain or both, and leaves unclassified bookings to the empty filter', () => {
    expect(filterBookings(rows, filters({ domains: ['film'] }), today).map((r) => r.id)).toEqual(['b']);
    expect(filterBookings(rows, filters({ domains: ['photo'] }), today).map((r) => r.id)).toEqual(['p', 'b']);
    expect(filterBookings(rows, filters(), today)).toHaveLength(3);
    expect(hasActiveFilters(filters({ domains: ['photo'] }))).toBe(true);
  });

  it('counts beside the domain facet with every other filter applied', () => {
    const counts = facetCounts(rows, filters({ stages: ['booked'] }), today);
    expect(counts.domains).toEqual({ photo: 2, film: 1 });
  });

  it('names chips from the bookings, most-booked first', () => {
    expect(domainFacets(rows, filters(), today)).toEqual([
      { key: 'photo', label: 'Photography', count: 2 },
      { key: 'film', label: 'Videography', count: 1 },
    ]);
  });

  it('finds a booking by its domain and category words', () => {
    expect(matchesSearch(rows[1], 'videography')).toBe(true);
    expect(matchesSearch(rows[1], 'weddings')).toBe(true);
    expect(matchesSearch(rows[2], 'videography')).toBe(false);
  });
});

describe('standard internal form fields', () => {
  const design = (over: Partial<Parameters<typeof validFormDesign>[0]> = {}) => validFormDesign({
    title: 'Weddings', introduction: '', askDate: true, askDetails: true, askPackages: false, fields: [], ...over,
  });

  it('defaults the internal fields off and keeps them when asked', () => {
    const off = design();
    expect([off.askPhone, off.askScheduled, off.askDelivery, off.askOccasions, off.askOutfits, off.askPictures])
      .toEqual([false, false, false, false, false, false]);
    const on = design({ askPhone: true, askScheduled: true, askDelivery: true, askOccasions: true, askOutfits: true, askPictures: true });
    expect([on.askPhone, on.askScheduled, on.askDelivery, on.askOccasions, on.askOutfits, on.askPictures])
      .toEqual([true, true, true, true, true, true]);
  });

  it('captures phone, occasions and counts as labelled answers when asked', () => {
    const form = design({ askPhone: true, askOccasions: true, askOutfits: true });
    const got = captureBookingFormResponse(form, {
      answers: { phone: '0803 000 0000', occasions: 'Wedding, 20 Dec 2026', outfits: '3', pictures: '40' },
    });
    expect(got.answers).toEqual([
      { id: 'phone', label: 'Phone', type: 'text', value: '0803 000 0000' },
      { id: 'occasions', label: 'Occasions', type: 'long_text', value: 'Wedding, 20 Dec 2026' },
      { id: 'outfits', label: 'Outfits', type: 'number', value: '3' },
    ]);
  });

  it('leaves standard answers out when the form does not ask', () => {
    const got = captureBookingFormResponse(design(), { answers: { phone: '0803', outfits: '3' } });
    expect(got.answers).toEqual([]);
  });

  it('refuses a count that is not a whole number', () => {
    expect(() => captureBookingFormResponse(design({ askPictures: true }), { answers: { pictures: 'lots' } }))
      .toThrow('whole number of pictures');
  });
});

describe('form builder blocks', () => {
  const base = validFormDesign({
    title: 'Weddings', introduction: '', askDate: true, askDetails: true, askPackages: true,
    askPhone: true, askScheduled: true, askDelivery: true, askOccasions: true, askOutfits: true, askPictures: true,
    fields: [],
  });

  it('reads the classic order when no arrangement is saved', () => {
    expect(bookingFormBlockOrder(base)).toEqual(
      ['phone', 'preferredDate', 'notes', 'scheduled', 'delivery', 'occasions', 'outfits', 'pictures', 'packages', 'service'],
    );
  });

  it('asks in the saved arrangement, keeping leftovers after it', () => {
    const arranged = bookingFormBlockOrder({ ...base, blockOrder: ['service', 'pictures', 'notes'] });
    expect(arranged.slice(0, 3)).toEqual(['service', 'pictures', 'notes']);
    expect(arranged).toHaveLength(10);
  });

  it('lets a saved arrangement remove Service entirely', () => {
    const removed = bookingFormBlockOrder({ ...base, blockOrder: ['notes', 'pictures'] });
    expect(removed).not.toContain('service');
    expect(removed[0]).toBe('notes');
  });

  it('validates the arrangement against the blocks that exist', () => {
    const saved = validFormDesign({
      ...base, blockOrder: ['notes', 'notes', 'ghost', 'pictures'],
    });
    expect(saved.blockOrder).toEqual(['notes', 'pictures']);
  });

  it('captures a checkbox question as its chosen options, and refuses other words', () => {
    const form = validFormDesign({
      title: 'Extras', introduction: '', askDate: false, askDetails: false, askPackages: false,
      fields: [{ id: '11111111-1111-1111-1111-111111111111', label: 'Add-ons', type: 'checkbox', required: false, options: ['Album', 'Drone'] }],
    });
    expect(captureBookingFormResponse(form, { answers: { '11111111-1111-1111-1111-111111111111': 'Album · Drone' } }).answers)
      .toEqual([{ id: '11111111-1111-1111-1111-111111111111', label: 'Add-ons', type: 'checkbox', value: 'Album · Drone' }]);
    expect(() => captureBookingFormResponse(form, { answers: { '11111111-1111-1111-1111-111111111111': 'Album · Boat' } }))
      .toThrow('valid answer for “Add-ons”');
  });
});

describe('dateBounds', () => {
  /* today is Saturday 2026-12-12 in every row above. */
  it('spans today and tomorrow as single days', () => {
    expect(dateBounds('today', today)).toEqual({ from: '2026-12-12', to: '2026-12-12' });
    expect(dateBounds('tomorrow', today)).toEqual({ from: '2026-12-13', to: '2026-12-13' });
  });

  it('runs this week Monday to Sunday', () => {
    expect(dateBounds('this-week', today)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(dateBounds('this-week', '2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(dateBounds('this-week', '2026-12-14')).toEqual({ from: '2026-12-14', to: '2026-12-20' });
  });

  it('spans the next seven and thirty days from today, inclusive', () => {
    expect(dateBounds('next-7', today)).toEqual({ from: '2026-12-12', to: '2026-12-18' });
    expect(dateBounds('next-30', today)).toEqual({ from: '2026-12-12', to: '2027-01-10' });
    expect(dateBounds('past-30', today)).toEqual({ from: '2026-11-13', to: '2026-12-12' });
  });

  it('spans the calendar month', () => {
    expect(dateBounds('this-month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(dateBounds('this-month', '2027-02-10')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });

  it('opens the custom range on either side and reads a backwards range either way', () => {
    expect(dateBounds('custom', today, '2026-12-20', '')).toEqual({ from: '2026-12-20', to: null });
    expect(dateBounds('custom', today, '', '2026-12-20')).toEqual({ from: null, to: '2026-12-20' });
    expect(dateBounds('custom', today, '2026-12-20', '2026-12-13')).toEqual({ from: '2026-12-13', to: '2026-12-20' });
    expect(dateBounds('all', today)).toEqual({ from: null, to: null });
  });

  it('shifts days across month and year ends', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('date filtering', () => {
  const rows = [
    booking({ id: 'today', on: '2026-12-12' }),
    booking({ id: 'soon', on: '2026-12-20', occasions: occ('Wedding', '2026-12-20'), deliveryDate: '2027-01-05' }),
    booking({ id: 'other-occasion', on: '2026-11-30', occasions: occ('Engagement', '2026-12-14'), deliveryDate: null }),
    booking({ id: 'past', on: '2026-12-01', deliveryDate: '2026-12-25' }),
    booking({ id: 'undated', on: null, at: null, occasions: occ(null), deliveryDate: null }),
  ];

  it('narrows the scheduled day to a preset', () => {
    expect(filterBookings(rows, filters({ dateRange: 'today' }), today).map((r) => r.id)).toEqual(['today']);
    expect(filterBookings(rows, filters({ dateRange: 'next-7' }), today).map((r) => r.id)).toEqual(['today']);
    expect(filterBookings(rows, filters({ dateRange: 'this-month' }), today).map((r) => r.id)).toEqual(['today', 'soon', 'past']);
    expect(filterBookings(rows, filters({ dateRange: 'past-30' }), today).map((r) => r.id)).toEqual(['today', 'other-occasion', 'past']);
  });

  it('reads the occasion day its own way, apart from the work day', () => {
    const got = filterBookings(rows, filters({ dateField: 'occasion', dateRange: 'next-7' }), today);
    expect(got.map((r) => r.id)).toEqual(['other-occasion']);
    expect(bookingDates(rows[2], 'occasion')).toEqual(['2026-12-14']);
  });

  it('reads the promised delivery day its own way', () => {
    const got = filterBookings(rows, filters({ dateField: 'delivery', dateRange: 'this-month' }), today);
    expect(got.map((r) => r.id)).toEqual(['past']);
    expect(filterBookings(rows, filters({ dateField: 'delivery', dateRange: 'custom', dateFrom: '2027-01-01' }), today).map((r) => r.id)).toEqual(['soon']);
  });

  it('matches any of a booking dates under any', () => {
    const got = filterBookings(rows, filters({ dateField: 'any', dateRange: 'next-7' }), today);
    expect(got.map((r) => r.id)).toEqual(['today', 'other-occasion']);
    expect(matchesDateFilter(rows[4], filters({ dateField: 'any', dateRange: 'this-month' }), today)).toBe(false);
  });

  it('shows only the bookings with no date of the chosen kind', () => {
    expect(filterBookings(rows, filters({ undatedOnly: true }), today).map((r) => r.id)).toEqual(['undated']);
    expect(filterBookings(rows, filters({ dateField: 'delivery', undatedOnly: true }), today).map((r) => r.id)).toEqual(['today', 'other-occasion', 'undated']);
  });

  it('counts each preset with every other filter applied, beside the undated count', () => {
    const counts = facetCounts(rows, filters({ dateField: 'delivery' }), today);
    expect(counts.dates.all).toBe(5);
    expect(counts.dates.today).toBe(0);
    expect(counts.dates['this-month']).toBe(1);
    expect(counts.dates['next-30']).toBe(2);
    expect(counts.undated).toBe(3);
  });

  it('counts as an active filter only when a range or the absence is chosen', () => {
    expect(hasActiveFilters(filters({ dateField: 'delivery' }))).toBe(false);
    expect(hasActiveFilters(filters({ dateRange: 'today' }))).toBe(true);
    expect(hasActiveFilters(filters({ undatedOnly: true }))).toBe(true);
    expect(hasActiveFilters(filters({ dateRange: 'custom', dateTo: '2026-12-31' }))).toBe(true);
  });
});

describe('date sorting', () => {
  it('soonest by delivery reads delivery days, and undated deliveries fall last', () => {
    const rows = [
      booking({ id: 'later', on: '2026-12-13', deliveryDate: '2027-01-05' }),
      booking({ id: 'none', on: '2026-12-14', deliveryDate: null }),
      booking({ id: 'sooner', on: '2026-12-01', deliveryDate: '2026-12-25' }),
    ];
    expect(applyRegisterFilters(rows, filters({ dateField: 'delivery', sort: 'soonest' }), today).map((r) => r.id))
      .toEqual(['sooner', 'later', 'none']);
    expect(applyRegisterFilters(rows, filters({ dateField: 'delivery', sort: 'latest' }), today).map((r) => r.id))
      .toEqual(['later', 'sooner', 'none']);
  });

  it('soonest by occasion reads the soonest occasion day a booking carries', () => {
    const rows = [
      booking({ id: 'a', on: '2026-12-13', occasions: occ('Wedding', '2026-12-21') }),
      booking({ id: 'b', on: '2026-12-20', occasions: [{ occasion: 'Engagement', occasionOn: '2026-12-02' }, { occasion: 'Wedding', occasionOn: '2026-12-25' }] }),
    ];
    expect(applyRegisterFilters(rows, filters({ dateField: 'occasion', sort: 'soonest' }), today).map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('keeps the scheduled section order when scheduled dates are read', () => {
    const rows = [
      booking({ id: 'past', on: '2026-12-01' }),
      booking({ id: 'next', on: '2026-12-13' }),
    ];
    expect(applyRegisterFilters(rows, filters({ sort: 'soonest' }), today).map((r) => r.id)).toEqual(['next', 'past']);
  });

  it('states each date a booking carries as its own fact', () => {
    expect(bookingDateFacts(booking({
      on: '2026-12-13', at: '10:00:00',
      occasions: [{ occasion: 'Engagement', occasionOn: '2026-12-02' }, { occasion: 'Wedding', occasionOn: '2026-12-13' }],
      deliveryDate: '2027-01-05',
    })).map((f) => f.field)).toEqual(['scheduled', 'occasion', 'delivery']);
    expect(bookingDateFacts(booking({ on: null, at: null, occasions: occ(null) })))
      .toEqual([{ field: 'scheduled', label: 'No date set' }]);
  });
});
