import { describe, it, expect } from 'vitest';
import { invoiceStatusKey, sayInvoiceStatus, type InvoiceSummary } from '@/weave/payments/shape';
import {
  amountsOf, applyPaymentsFilters, boardColumns, filterInvoices, groupByMonth,
  hasActiveFilters, matchesSearch, sayOwing, statusCounts,
  type PaymentsFilters,
} from '@/weave/payments/register';

/**
 * The payments register's readings, pinned without a browser.
 *
 * The month list, table and board are drawings of these functions, so what
 * is worth pinning is the arithmetic: status derived from the amounts,
 * counts composed with the search applied, and amounts totalled per currency
 * without ever converting between them.
 */
const ngn = (naira: number) => naira * 100;

const invoice = (over: Partial<InvoiceSummary> = {}): InvoiceSummary => ({
  number: 1, clientName: 'Adaeze Okafor', description: 'Wedding photography',
  currency: 'NGN', totalMinor: ngn(200_000), depositMinor: null,
  issuedAt: '2026-12-01T10:00:00Z', voidedAt: null, receivedMinor: 0,
  bookingId: 'b1', ...over,
});

const filters = (over: Partial<PaymentsFilters> = {}): PaymentsFilters => ({
  statuses: [], query: '', sort: 'newest', ...over,
});

describe('invoiceStatusKey', () => {
  it('derives each standing from the amounts', () => {
    expect(invoiceStatusKey(invoice())).toBe('unpaid');
    expect(invoiceStatusKey(invoice({
      depositMinor: ngn(50_000),
    }))).toBe('deposit');
    expect(invoiceStatusKey(invoice({
      depositMinor: ngn(50_000), receivedMinor: ngn(50_000),
    }))).toBe('balance');
    expect(invoiceStatusKey(invoice({
      receivedMinor: ngn(200_000),
    }))).toBe('paid');
    expect(invoiceStatusKey(invoice({
      voidedAt: '2026-12-02T00:00:00Z', receivedMinor: ngn(200_000),
    }))).toBe('voided');
  });

  it('labels them in the words the register shows', () => {
    expect(sayInvoiceStatus('deposit')).toBe('Deposit outstanding');
    expect(sayInvoiceStatus('paid')).toBe('Paid in full');
  });

  it('amountsOf carries the balance and how much is already in', () => {
    const got = amountsOf(invoice({ receivedMinor: ngn(50_000) }));
    expect(got).toMatchObject({ status: 'balance', balance: ngn(150_000), progress: 25 });
  });
});

describe('matchesSearch', () => {
  const inv = invoice({ number: 42, description: 'Album retouching' });

  it('finds a client word, a number and the status word', () => {
    expect(matchesSearch(inv, 'adaeze')).toBe(true);
    expect(matchesSearch(inv, '42')).toBe(true);
    expect(matchesSearch(inv, 'unpaid')).toBe(true);
    expect(matchesSearch(inv, 'album')).toBe(true);
  });

  it('needs every term to land', () => {
    expect(matchesSearch(inv, 'adaeze album')).toBe(true);
    expect(matchesSearch(inv, 'adaeze missing')).toBe(false);
  });
});

describe('filtering and counts', () => {
  const rows = [
    invoice({ number: 1, clientName: 'Ada', receivedMinor: 0 }),
    invoice({ number: 2, clientName: 'Ada', receivedMinor: ngn(200_000) }),
    invoice({ number: 3, clientName: 'Bisi', depositMinor: ngn(50_000) }),
    invoice({ number: 4, clientName: 'Bisi', receivedMinor: ngn(80_000) }),
  ];

  it('composes status set and search', () => {
    const got = filterInvoices(rows, filters({ statuses: ['unpaid', 'deposit'], query: 'bisi' }));
    expect(got.map((r) => r.number)).toEqual([3]);
  });

  it('counts each status with the search applied', () => {
    const counts = statusCounts(rows, filters({ query: 'ada' }));
    expect(counts.unpaid).toBe(1);
    expect(counts.paid).toBe(1);
    expect(counts.deposit).toBe(0);
    expect(counts.balance).toBe(0);
    expect(counts.voided).toBe(0);
  });

  it('knows when the clear action earns its place', () => {
    expect(hasActiveFilters(filters())).toBe(false);
    expect(hasActiveFilters(filters({ sort: 'due' }))).toBe(false);
    expect(hasActiveFilters(filters({ statuses: ['paid'] }))).toBe(true);
    expect(hasActiveFilters(filters({ query: 'ada' }))).toBe(true);
  });
});

describe('sorts', () => {
  const rows = [
    invoice({ number: 1, clientName: 'Bisi', totalMinor: ngn(100_000) }),
    invoice({ number: 2, clientName: 'Ada', totalMinor: ngn(300_000), receivedMinor: ngn(100_000) }),
    invoice({ number: 3, clientName: 'Ada', totalMinor: ngn(50_000), receivedMinor: ngn(50_000) }),
  ];

  it('newest and oldest follow the invoice number', () => {
    expect(applyPaymentsFilters(rows, filters({ sort: 'newest' })).map((r) => r.number)).toEqual([3, 2, 1]);
    expect(applyPaymentsFilters(rows, filters({ sort: 'oldest' })).map((r) => r.number)).toEqual([1, 2, 3]);
  });

  it('highest due puts the largest balance first, paid work last', () => {
    expect(applyPaymentsFilters(rows, filters({ sort: 'due' })).map((r) => r.number)).toEqual([2, 1, 3]);
  });

  it('highest total and client A–Z', () => {
    expect(applyPaymentsFilters(rows, filters({ sort: 'total' })).map((r) => r.number)).toEqual([2, 1, 3]);
    expect(applyPaymentsFilters(rows, filters({ sort: 'client' })).map((r) => r.number)).toEqual([3, 2, 1]);
  });
});

describe('groupByMonth and boardColumns', () => {
  it('states the month once for a whole month', () => {
    const rows = [
      invoice({ number: 2, issuedAt: '2026-12-10T00:00:00Z' }),
      invoice({ number: 1, issuedAt: '2026-12-02T00:00:00Z' }),
      invoice({ number: 3, issuedAt: '2026-11-20T00:00:00Z' }),
    ];
    const months = groupByMonth(rows);
    expect(months.map((m) => m.label)).toEqual(['December 2026', 'November 2026']);
    expect(months[0].invoices.map((i) => i.number)).toEqual([2, 1]);
  });

  it('holds the five statuses in money order, empty ones included', () => {
    const rows = [
      invoice({ number: 1 }),
      invoice({ number: 2, receivedMinor: ngn(200_000) }),
    ];
    const columns = boardColumns(rows, 'newest');
    expect(columns.map((c) => c.status)).toEqual(['unpaid', 'deposit', 'balance', 'paid', 'voided']);
    expect(columns[0].invoices.map((i) => i.number)).toEqual([1]);
    expect(columns[3].invoices.map((i) => i.number)).toEqual([2]);
    expect(columns[4].invoices).toEqual([]);
  });
});

describe('sayOwing', () => {
  it('totals what is due per currency and what came in this month', () => {
    const rows = [
      invoice({ number: 1, totalMinor: ngn(200_000), receivedMinor: ngn(50_000) }),
      invoice({ number: 2, totalMinor: ngn(100_000) }),
      invoice({ number: 3, totalMinor: ngn(500_000), receivedMinor: ngn(500_000) }),
      invoice({ number: 4, totalMinor: ngn(900_000), voidedAt: '2026-12-01T00:00:00Z' }),
    ];
    expect(sayOwing(rows, [{ currency: 'NGN', amount: ngn(265_000) }]))
      .toBe('2 invoices outstanding · ₦250,000 due · ₦265,000 received this month');
  });

  it('states a clear book plainly', () => {
    const rows = [invoice({ receivedMinor: ngn(200_000) })];
    expect(sayOwing(rows, [])).toBe('No invoices outstanding');
  });
});
