/** Invoice and payment amounts use the studio's two-decimal minor units. */
import type { BookingPackage } from '@/weave/bookings/shape';

export const MAX_INVOICE_MINOR = 99_999_999_999;

export type InvoicePayment = {
  id: string;
  amountMinor: number;
  receivedOn: string;
  reference: string | null;
  voidedAt: string | null;
};

export type InvoiceTerms = {
  number: number;
  clientName: string | null;
  description: string;
  currency: string;
  totalMinor: number;
  depositMinor: number | null;
  instructions: string | null;
  issuedAt: string;
  voidedAt: string | null;
  receivedMinor: number;
};

export type InvoicePackageLine = Pick<BookingPackage, 'name' | 'quantity' | 'unitMinor'>;

export type BookingInvoice = InvoiceTerms & {
  id: string;
  shareToken: string;
  payments: InvoicePayment[];
  packageLines: InvoicePackageLine[];
  /** Pictures this additional invoice bills; null on the original invoice. */
  additionalPictures: number | null;
};

export type InvoiceSummary = Omit<InvoiceTerms, 'instructions'> & {
  bookingId: string;
};

export type ReceiptPayment = Pick<InvoicePayment, 'id' | 'amountMinor' | 'receivedOn'>;

export type ClientInvoice = InvoiceSummary & {
  shareToken: string;
  payments: ReceiptPayment[];
};

export type SharedInvoice = InvoiceTerms & {
  studioName: string;
  payments: ReceiptPayment[];
  packageLines: InvoicePackageLine[];
};

export type InvoicePrice =
  | { source: 'packages'; currency: string; totalMinor: number }
  | { source: 'quote'; currency: string; pricedSubtotal: number; fixedCurrency: boolean }
  | { source: 'unavailable'; problem: string };

export type BookingBilling = {
  confirmed: boolean;
  packageRevision: string;
  canEditPackages: boolean;
  packages: BookingPackage[];
  price: InvoicePrice;
  invoices: BookingInvoice[];
  /** Pictures agreed for this booking; null until recorded. */
  picturesTotal: number | null;
  /** Distinct image files in this booking's submitted gallery selections. */
  selectedPictures: number;
  /** Additional pictures already billed by active additional invoices. */
  billedAdditionalPictures: number;
};

export function extraPictures(
  picturesTotal: number | null,
  selectedPictures: number,
  billedAdditionalPictures = 0,
): number {
  if (picturesTotal === null) return 0;
  return Math.max(selectedPictures - picturesTotal - billedAdditionalPictures, 0);
}

export function sayExtraPictures(count: number): string {
  return count === 1
    ? '1 additional picture beyond the agreed total'
    : `${count} additional pictures beyond the agreed total`;
}

export function amountInMinorUnits(value: string): number | null {
  const match = /^(\d{0,9})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function isInvoiceCurrency(currency: string) {
  return /^[A-Z]{3}$/.test(currency)
    && Intl.supportedValuesOf('currency').includes(currency)
    && new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits === 2;
}

export function priceForInvoice(
  packages: Pick<BookingPackage, 'unitMinor' | 'quantity' | 'currency'>[],
  organisationCurrency: string | null = null,
): InvoicePrice {
  const priced = packages.filter((pack) => pack.unitMinor !== null);
  /* The organisation's configured currency supplies the fallback when no
   * package carries one; NGN remains only for organisations yet to set it. */
  const currency = (priced[0]?.currency ?? packages[0]?.currency ?? organisationCurrency ?? 'NGN').trim().toUpperCase();
  if (priced.some((pack) => pack.currency.trim().toUpperCase() !== currency)) {
    return { source: 'unavailable', problem: 'An invoice requires all priced packages to use the same currency.' };
  }
  const total = priced.reduce((sum, pack) => sum + (pack.unitMinor ?? 0) * pack.quantity, 0);
  if (total > MAX_INVOICE_MINOR || (priced.length > 0 && !isInvoiceCurrency(currency))) {
    return { source: 'unavailable', problem: 'Package total unavailable for invoicing.' };
  }
  if (priced.length > 0 && priced.length === packages.length) {
    return total > 0
      ? { source: 'packages', currency, totalMinor: total }
      : { source: 'unavailable', problem: 'No payment due for these packages.' };
  }
  return {
    source: 'quote', currency: isInvoiceCurrency(currency) ? currency : 'NGN',
    pricedSubtotal: total, fixedCurrency: priced.length > 0,
  };
}

export function invoiceBalance(invoice: Pick<InvoiceTerms, 'totalMinor' | 'depositMinor' | 'receivedMinor' | 'voidedAt'>) {
  if (invoice.voidedAt) return { balance: 0, depositDue: null, status: 'Voided' };
  const balance = invoice.totalMinor - invoice.receivedMinor;
  const depositDue = invoice.depositMinor === null
    ? null : Math.max(0, invoice.depositMinor - invoice.receivedMinor);
  const status = balance === 0 ? 'Paid in full'
    : depositDue ? 'Deposit outstanding'
      : invoice.receivedMinor > 0 ? 'Balance outstanding' : 'Unpaid';
  return { balance, depositDue, status };
}

/**
 * Where an invoice stands, as a key the register can filter and colour by.
 *
 * Derived from the amounts every time — there is no status column to rot —
 * and labelled in one mapping, as booking stages are.
 */
export type InvoiceStatus = 'unpaid' | 'deposit' | 'balance' | 'paid' | 'voided';

export const INVOICE_STATUSES: { value: InvoiceStatus; label: string }[] = [
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'deposit', label: 'Deposit outstanding' },
  { value: 'balance', label: 'Balance outstanding' },
  { value: 'paid', label: 'Paid in full' },
  { value: 'voided', label: 'Voided' },
];

export function invoiceStatusKey(
  invoice: Pick<InvoiceTerms, 'totalMinor' | 'depositMinor' | 'receivedMinor' | 'voidedAt'>,
): InvoiceStatus {
  switch (invoiceBalance(invoice).status) {
    case 'Paid in full': return 'paid';
    case 'Deposit outstanding': return 'deposit';
    case 'Balance outstanding': return 'balance';
    case 'Voided': return 'voided';
    default: return 'unpaid';
  }
}

export function sayInvoiceStatus(status: InvoiceStatus): string {
  return INVOICE_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export const INVOICE_TOKEN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
