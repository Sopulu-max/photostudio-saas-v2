import { describe, it, expect } from 'vitest';
import {
  buildWorkQueue, daysSince, outstanding, sayNotHandedOver, sayNotSent,
  sayShortOfPromise, sayStanding, sayToday, sayUnanswered, sayWaiting, scheduleThrough,
  type Dashboard,
} from '@/weave/dashboard/shape';
import {
  bookingsSection, clientsSection, moneySection,
} from '@/weave/dashboard/sections';
import type { StudioOverview } from '@/weave/dashboard/overview';

const empty: Dashboard = {
  unanswered: [], unscheduled: [], notHandedOver: [], shortOfPromise: [], notSent: [],
};

const asked = (requestedAt: string) => ({
  id: 'r', clientName: 'Ada', wants: 'Headshots', requestedAt,
});

const NOW = new Date('2026-11-25T09:00:00Z');

it('includes today in the seven-day schedule across a year boundary', () => {
  expect(scheduleThrough('2026-12-29')).toBe('2027-01-04');
});

describe('the words on the dashboard', () => {
  /*
   * The rule broken most often here. Labels are nouns, actions are verbs,
   * and nothing on screen addresses whoever is reading it. These hold the
   * line rather than trusting anybody to remember it.
   */
  const everySentence = [
    sayUnanswered([]), sayUnanswered([asked('2026-11-20')]),
    sayNotHandedOver([]), sayShortOfPromise([]), sayNotSent([]),
    sayStanding(empty, 0),
  ];

  it('never addresses the reader', () => {
    for (const said of everySentence) {
      expect(said).not.toMatch(/\byou\b|\byour\b|\bme\b|\bmy\b|\bwe\b|\bour\b/i);
    }
  });

  it('never asks a question', () => {
    for (const said of everySentence) expect(said).not.toContain('?');
  });

  /* A full stop makes it prose. A reading is a statement, not a sentence. */
  it('states rather than narrates', () => {
    for (const said of everySentence) expect(said.endsWith('.')).toBe(false);
  });
});

describe('what is outstanding', () => {
  it('counts unanswered requests', () => {
    expect(sayUnanswered([asked('2026-11-20')])).toBe('1 unanswered request');
    expect(sayUnanswered([asked('2026-11-20'), asked('2026-11-24')]))
      .toBe('2 unanswered requests');
  });

  /*
   * Read off the gallery now rather than off a shoot somebody marked as
   * having happened: pictures sitting in an unshared gallery ARE the evidence
   * the work was done, and nobody has to remember to tick anything.
   */
  it('names galleries with pictures in them that nobody has been shown', () => {
    expect(sayNotHandedOver([{
      bookingId: 'j', clientName: 'Ada', galleryId: 'g', galleryName: "Ada's pictures", have: 40,
    }])).toBe('1 gallery not handed over');
  });

  it('totals how far short of the agreed count galleries are', () => {
    expect(sayShortOfPromise([
      { galleryId: 'g1', bookingId: 'j', name: "Ada's pictures", have: 10, promised: 40 },
      { galleryId: 'g2', bookingId: 'k', name: "Chidi's pictures", have: 8, promised: 10 },
    ])).toBe('2 galleries short by 32 files');
  });

  it('names orders paid for and still here', () => {
    expect(sayNotSent([{ id: 'o', clientName: 'Ada', paidAt: '2026-11-10' }]))
      .toBe('1 paid order awaiting fulfilment');
  });

  it('includes unscheduled bookings and staffing gaps in the outstanding total', () => {
    expect(outstanding({
      ...empty,
      unanswered: [asked('2026-11-20')],
      unscheduled: [{ id: 'b', clientName: 'Ada', occasion: null }],
      notSent: [{ id: 'o', clientName: null, paidAt: '2026-11-10' }],
    }, 2)).toBe(5);
  });
});

describe('how long something has been waiting', () => {
  it('counts whole days, not hours', () => {
    expect(daysSince('2026-11-20T23:00:00Z', NOW)).toBe(5);
    expect(daysSince('2026-11-25T01:00:00Z', NOW)).toBe(0);
  });

  it('never reads as a negative age when a date is ahead', () => {
    expect(daysSince('2026-12-01T00:00:00Z', NOW)).toBe(0);
  });

  it('gives a duration rather than a day name', () => {
    expect(sayWaiting('2026-11-25T01:00:00Z', NOW)).toBe('Today');
    expect(sayWaiting('2026-11-24T01:00:00Z', NOW)).toBe('1 day');
    expect(sayWaiting('2026-11-18T01:00:00Z', NOW)).toBe('7 days');
  });
});

describe('the day under the title', () => {
  it('leads with the shoots and the money in', () => {
    expect(sayToday({
      shoots: 3, receipts: '₦120,000', clientsAdded: 2, ordersPlaced: 1, deadlines: 2, requests: 0,
    })).toBe('3 shoots · ₦120,000 received · 2 clients added · 1 order · 2 deadlines');
  });

  it('omits what did not happen rather than reading zeros', () => {
    expect(sayToday({
      shoots: 1, receipts: null, clientsAdded: 0, ordersPlaced: 0, deadlines: 0, requests: 1,
    })).toBe('1 shoot · 1 request');
  });

  it('states a quiet day plainly', () => {
    expect(sayToday({
      shoots: 0, receipts: null, clientsAdded: 0, ordersPlaced: 0, deadlines: 0, requests: 0,
    })).toBe('Nothing recorded today');
  });

  it('keeps the house voice: no reader addressed, no full stop', () => {
    const said = sayToday({
      shoots: 2, receipts: '₦5,000', clientsAdded: 1, ordersPlaced: 1, deadlines: 1, requests: 1,
    });
    expect(said).not.toMatch(/\byou\b|\byour\b|\bme\b|\bmy\b|\bwe\b|\bour\b/i);
    expect(said.endsWith('.')).toBe(false);
  });
});

/*
 * A partial overview: sections read only the fields they name, so the rest is
 * filled with the emptiest honest values rather than a second factory.
 */
function overview(over: Partial<StudioOverview> = {}): StudioOverview {
  const base = {
    range: { key: 'month', label: 'December 2026', from: '2026-12-01', through: '2026-12-12' },
    primaryCurrency: 'NGN',
    bookings: {
      open: 0, requests: 0, scheduled: 0, undated: 0, nextSeven: 0, unstaffed: 0,
      createdInRange: 0, previousCreatedInRange: 0, byStage: [], byOccasion: [], upcomingOccasions: [],
    },
    clients: { total: 0, new: 0, repeat: 0, awaiting: 0, newest: [] },
    today: {
      receipts: [], shoots: 0, requests: 0, clientsAdded: 0, ordersPlaced: 0, ordersPaid: 0,
      orderValue: [], deadlines: 0, galleriesShared: 0, bookingsCreated: 0,
    },
    calendar: { shoots: 0, deadlines: 0, today: 0 },
    galleries: { total: 0, published: 0, drafts: 0, expiring: 0, selectionsDue: 0 },
    payments: { received: [], outstanding: [], issued: 0, open: 0 },
    receiptsBreakdown: { invoices: [], store: [], combined: [], previousCombined: [], deltaPct: null },
    revenueSeries: [],
    sparklines: { receipts: [], bookings: [], orders: [] },
    orders: { placed: 0, previousPlaced: 0, paid: 0, unpaid: 0, toFulfil: 0, value: [] },
    store: { priceLists: 0, products: 0, variants: 0 },
    packages: { total: 0, published: 0, drafts: 0 },
    deliverables: { total: 0, digital: 0, physical: 0 },
    team: { active: 0, roles: 0, assigned: 0, unstaffed: 0 },
    followUps: { active: 0, paused: 0, sent: 0 },
    activity: [{ label: 'Sat', value: 0 }],
  } as StudioOverview;
  return { ...base, ...over };
}

describe('module sections', () => {
  it('money leads with today, then the period, then what is outstanding', () => {
    const model = moneySection(overview({
      today: {
        receipts: [{ currency: 'NGN', amount: 12_000_000 }], shoots: 0, requests: 0,
        clientsAdded: 0, ordersPlaced: 0, ordersPaid: 0, orderValue: [], deadlines: 0,
        galleriesShared: 0, bookingsCreated: 0,
      },
      payments: {
        received: [], outstanding: [{ currency: 'NGN', amount: 31_000_00 }], issued: 4, open: 2,
      },
    }));
    expect(model.eyebrow).toBe('Money');
    expect(model.readings[0]).toMatchObject({ label: 'Received today', value: '₦120,000' });
    expect(model.readings[2]).toMatchObject({ label: 'Outstanding', warn: true });
    expect(model.href).toBe('/payments');
  });

  it('bookings carries today shoots and warns on unstaffed work', () => {
    const model = bookingsSection(overview({
      bookings: {
        open: 18, requests: 2, scheduled: 9, undated: 3, nextSeven: 4, unstaffed: 1,
        createdInRange: 5, previousCreatedInRange: 3, byStage: [], byOccasion: [],
        upcomingOccasions: [{ label: 'Wedding', count: 2, nextOn: '2026-12-20', clients: ['Adaeze Okafor'] }],
      },
    }));
    expect(model.reading).toBe('18 open bookings · 2 requests');
    expect(model.readings.find((r) => r.label === 'Next seven days')).toMatchObject({ value: '4', warn: true });
    expect(model.readings.find((r) => r.label === 'Shoots today')).toMatchObject({ value: '0' });
    expect(model.readings.find((r) => r.label === 'Next occasion'))
      .toMatchObject({ value: 'Wedding', detail: 'Next on 20 Dec' });
  });

  it('clients warns only when an answer is owed', () => {
    const quiet = clientsSection(overview());
    expect(quiet.readings.every((r) => !r.warn)).toBe(true);
    const owed = clientsSection(overview({
      clients: { total: 42, new: 7, repeat: 9, awaiting: 2, newest: [] },
    }));
    expect(owed.reading).toBe('42 clients · 2 awaiting an answer');
    expect(owed.readings.find((r) => r.label === 'Awaiting an answer')).toMatchObject({ value: '2', warn: true });
  });
});

describe('the line under the title', () => {
  it('reports a clear board without a zero', () => {
    expect(sayStanding(empty, 0)).toBe('Nothing outstanding');
  });

  it('leads with what is outstanding', () => {
    expect(sayStanding({ ...empty, unanswered: [asked('2026-11-20')] }, 0))
      .toBe('1 item outstanding');
  });
});

describe('action queue builder', () => {
  it('combines requests, unstaffed shoots, unscheduled bookings, galleries, and orders with honest progress', () => {
    const items = buildWorkQueue(
      {
        unanswered: [asked('2026-11-20')],
        unscheduled: [{ id: 'b2', clientName: 'Chidi', occasion: 'Portraits' }],
        notHandedOver: [{ bookingId: 'b1', clientName: 'Ada', galleryId: 'g1', galleryName: "Ada's gallery", have: 12 }],
        shortOfPromise: [{ bookingId: 'b3', galleryId: 'g2', name: 'Wedding', have: 10, promised: 40 }],
        notSent: [{ id: 'o1', clientName: 'Bisi', paidAt: '2026-11-21T08:00:00Z' }],
        unpaidOrders: [{ id: 'o2', clientName: 'Tunde', placedAt: '2026-11-25T08:00:00Z' }],
      },
      [{ id: 's1', on: '2026-11-26', at: '10:00:00', occasion: 'Ceremony', clientName: 'Kemi', crew: [], needsCrew: true }],
      NOW,
    );

    expect(items.map((item) => item.statusLabel)).toEqual([
      'Request',
      'No crew',
      'No date set',
      'Unshared',
      'Short of promise',
      'To fulfil',
      'Unpaid',
    ]);
    expect(items.find((item) => item.id === 'short:g2')).toMatchObject({
      tone: 'warn',
      progress: { current: 10, target: 40 },
      href: '/galleries/g2',
    });
    expect(items.find((item) => item.id === 'crew:s1')).toMatchObject({
      tone: 'warn',
      href: '/bookings/s1',
    });
  });
});
