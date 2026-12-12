import { describe, it, expect } from 'vitest';
import {
  buildWorkQueue, daysSince, outstanding, sayNotHandedOver, sayNotSent,
  sayShortOfPromise, sayStanding, sayUnanswered, sayWaiting, scheduleThrough,
  type Dashboard,
} from '@/weave/dashboard/shape';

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
