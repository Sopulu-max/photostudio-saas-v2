import { money } from '@/weave/store/shape';
import {
  INVOICE_STATUSES, invoiceBalance, invoiceStatusKey, sayInvoiceStatus,
  type InvoiceStatus, type InvoiceSummary,
} from './shape';

/**
 * The payments register, read three ways.
 *
 * One loaded set of invoices; the month list, the table and the board are
 * three readings of it. Everything here is pure — filtering, sorting,
 * grouping and counting — so the readings can be pinned by tests without a
 * browser, as the bookings register is.
 */

export type PaymentsSort = 'newest' | 'oldest' | 'due' | 'total' | 'client';

export type PaymentsFilters = {
  /** Empty means every status. */
  statuses: InvoiceStatus[];
  query: string;
  sort: PaymentsSort;
};

export type InvoiceAmounts = {
  status: InvoiceStatus;
  statusLabel: string;
  balance: number;
  /** Share of the total already received, 0–100. Voided invoices read 0. */
  progress: number;
};

/** The amounts a row or card shows, derived once here rather than per component. */
export function amountsOf(invoice: InvoiceSummary): InvoiceAmounts {
  const status = invoiceStatusKey(invoice);
  const { balance } = invoiceBalance(invoice);
  const progress = invoice.voidedAt || invoice.totalMinor <= 0
    ? 0
    : Math.min(100, Math.round((invoice.receivedMinor / invoice.totalMinor) * 100));
  return { status, statusLabel: sayInvoiceStatus(status), balance, progress };
}

/** Every term must land somewhere: client, description, number, status word, currency. */
export function matchesSearch(invoice: InvoiceSummary, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const status = invoiceStatusKey(invoice);
  const haystack = [
    invoice.clientName, invoice.description, String(invoice.number),
    sayInvoiceStatus(status), status, invoice.currency,
  ].filter(Boolean).join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function filterInvoices(
  invoices: InvoiceSummary[],
  filters: PaymentsFilters,
  omitStatuses = false,
): InvoiceSummary[] {
  return invoices.filter((invoice) => {
    if (!omitStatuses && filters.statuses.length > 0
      && !filters.statuses.includes(invoiceStatusKey(invoice))) return false;
    return matchesSearch(invoice, filters.query);
  });
}

export function hasActiveFilters(filters: PaymentsFilters): boolean {
  return filters.statuses.length > 0 || filters.query.trim() !== '';
}

/**
 * Counts beside the status chips: each status counted with the search
 * applied, so a count never promises rows the search has already removed.
 */
export function statusCounts(
  invoices: InvoiceSummary[],
  filters: PaymentsFilters,
): Record<InvoiceStatus, number> {
  const base = filterInvoices(invoices, filters, true);
  return Object.fromEntries(
    INVOICE_STATUSES.map(({ value }) => [
      value,
      base.filter((invoice) => invoiceStatusKey(invoice) === value).length,
    ]),
  ) as Record<InvoiceStatus, number>;
}

export function compareInvoices(a: InvoiceSummary, b: InvoiceSummary, sort: PaymentsSort): number {
  switch (sort) {
    case 'oldest':
      return a.number - b.number;
    case 'due':
      return amountsOf(b).balance - amountsOf(a).balance || b.number - a.number;
    case 'total':
      return b.totalMinor - a.totalMinor || b.number - a.number;
    case 'client':
      return (a.clientName ?? '').localeCompare(b.clientName ?? '') || b.number - a.number;
    case 'newest':
    default:
      return b.number - a.number;
  }
}

export function sortInvoices(invoices: InvoiceSummary[], sort: PaymentsSort): InvoiceSummary[] {
  return [...invoices].sort((a, b) => compareInvoices(a, b, sort));
}

export function applyPaymentsFilters(
  invoices: InvoiceSummary[],
  filters: PaymentsFilters,
): InvoiceSummary[] {
  return sortInvoices(filterInvoices(invoices, filters), filters.sort);
}

const monthHeading = new Intl.DateTimeFormat('en-GB', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});

export type InvoiceMonth = { key: string; label: string; invoices: InvoiceSummary[] };

/** Months holding invoices, in the order they arrive: the month stated once per group. */
export function groupByMonth(invoices: InvoiceSummary[]): InvoiceMonth[] {
  const months = new Map<string, InvoiceMonth>();
  for (const invoice of invoices) {
    const key = invoice.issuedAt.slice(0, 7);
    let month = months.get(key);
    if (!month) {
      month = {
        key,
        label: monthHeading.format(new Date(`${key}-01T00:00:00Z`)),
        invoices: [],
      };
      months.set(key, month);
    }
    month.invoices.push(invoice);
  }
  return [...months.values()];
}

export type PaymentsBoardColumn = {
  status: InvoiceStatus;
  label: string;
  invoices: InvoiceSummary[];
};

/** The five statuses in money order, each holding its invoices sorted. */
export function boardColumns(invoices: InvoiceSummary[], sort: PaymentsSort): PaymentsBoardColumn[] {
  const sorted = sortInvoices(invoices, sort);
  return INVOICE_STATUSES.map(({ value, label }) => ({
    status: value,
    label,
    invoices: sorted.filter((invoice) => invoiceStatusKey(invoice) === value),
  }));
}

function displayAmounts(amounts: { currency: string; amount: number }[]): string {
  return amounts.map(({ amount, currency }) => money(amount, currency)).join(' · ');
}

function countWord(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The line under the title: what is still owed, and what came in this month.
 * Amounts are totalled per currency — minor units are summed, never converted.
 */
export function sayOwing(
  invoices: InvoiceSummary[],
  receivedThisMonth: { currency: string; amount: number }[],
): string {
  const open = invoices.filter((invoice) => !invoice.voidedAt && amountsOf(invoice).balance > 0);
  const due = new Map<string, number>();
  for (const invoice of open) {
    due.set(invoice.currency, (due.get(invoice.currency) ?? 0) + amountsOf(invoice).balance);
  }
  const dueAmounts = Array.from(due, ([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

  const parts: string[] = [];
  if (open.length > 0) {
    parts.push(`${countWord(open.length, 'invoice outstanding', 'invoices outstanding')} · ${displayAmounts(dueAmounts)} due`);
  } else {
    parts.push('No invoices outstanding');
  }
  if (receivedThisMonth.length > 0) {
    parts.push(`${displayAmounts(receivedThisMonth)} received this month`);
  }
  return parts.join(' · ');
}
