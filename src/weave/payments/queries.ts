import 'server-only';

import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { BOOKING_PACKAGE_COLUMNS, bookedPackageOf, type BookingPackageRow } from '@/weave/bookings/packageSelection';
import {
  INVOICE_TOKEN, invoiceBalance, priceForInvoice,
  type BookingBilling, type BookingInvoice, type ClientInvoice, type InvoicePackageLine, type InvoiceSummary, type InvoiceTerms,
  type ReceiptPayment, type SharedInvoice,
} from './shape';

const SUMMARY = 'number, client_name, description, currency, total_minor, deposit_minor, '
  + 'issued_at, voided_at, invoice_received_minor';
const TERMS = SUMMARY + ', instructions, package_lines';
const STUDIO_INVOICE = TERMS + ', additional_pictures, id, share_token, payments:booking_payments(id, amount_minor, received_on, reference, voided_at)';
const RECEIPTS = 'payments:booking_payments(id, amount_minor, received_on)';

type SummaryRow = {
  number: number;
  client_name: string | null;
  description: string;
  currency: string;
  total_minor: number;
  deposit_minor: number | null;
  issued_at: string;
  voided_at: string | null;
  invoice_received_minor: number;
};

type TermsRow = SummaryRow & { instructions: string | null; package_lines: InvoicePackageLine[] };
type ReceiptRow = { id: string; amount_minor: number; received_on: string };
type StudioInvoiceRow = TermsRow & {
  id: string;
  share_token: string;
  additional_pictures: number | null;
  payments: (ReceiptRow & { reference: string | null; voided_at: string | null })[];
};

function receiptPayment(row: ReceiptRow): ReceiptPayment {
  return { id: row.id, amountMinor: row.amount_minor, receivedOn: row.received_on };
}

function summary(row: SummaryRow): Omit<InvoiceTerms, 'instructions'> {
  return {
    number: row.number,
    clientName: row.client_name,
    description: row.description,
    currency: row.currency,
    totalMinor: row.total_minor,
    depositMinor: row.deposit_minor,
    issuedAt: row.issued_at,
    voidedAt: row.voided_at,
    receivedMinor: row.invoice_received_minor,
  };
}

function terms(row: TermsRow): InvoiceTerms & { packageLines: InvoicePackageLine[] } {
  return { ...summary(row), instructions: row.instructions, packageLines: row.package_lines };
}

function studioInvoice(row: StudioInvoiceRow): BookingInvoice {
  return {
    ...terms(row), id: row.id, shareToken: row.share_token, additionalPictures: row.additional_pictures,
    payments: row.payments.map((payment) => ({
      ...receiptPayment(payment), reference: payment.reference, voidedAt: payment.voided_at,
    })),
  };
}

/** Read every matching row, including studios beyond the API's per-request row limit. */
async function readPaymentPages<Row>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: Row[] = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await read(from, from + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export type PaymentsRegisterData = {
  invoices: InvoiceSummary[];
  /** Receipts recorded this month, by currency. */
  receivedThisMonth: { currency: string; amount: number }[];
};

/**
 * Every invoice the studio has issued, with this month's receipts beside them.
 *
 * The register filters and sorts client-side, as the bookings register does,
 * so the whole set is read here — through the paged reader above, which is
 * what studios beyond the API's row limit already rely on for the overview.
 */
export async function paymentsRegister(today: string): Promise<PaymentsRegisterData | null> {
  const who = await whoIsAsking();
  if (!who) return null;
  const startOfMonth = `${today.slice(0, 7)}-01`;

  try {
    const [rows, receipts] = await Promise.all([
      readPaymentPages<SummaryRow & { booking_id: string }>((from, to) => db.from('booking_invoices')
        .select(SUMMARY + ', booking_id')
        .eq('studio_id', who.studioId)
        .order('number', { ascending: true }).range(from, to)),
      readPaymentPages<{ amount_minor: number; invoice: { currency: string; voided_at: string | null } }>((from, to) => db.from('booking_payments')
        .select('amount_minor, invoice:booking_invoices!inner(currency, voided_at)')
        .eq('studio_id', who.studioId).eq('invoice.studio_id', who.studioId)
        .is('voided_at', null).is('invoice.voided_at', null)
        .gte('received_on', startOfMonth).lte('received_on', today)
        .order('id').range(from, to)),
    ]);

    const received = new Map<string, number>();
    for (const receipt of receipts) {
      if (!receipt.invoice) continue;
      received.set(receipt.invoice.currency, (received.get(receipt.invoice.currency) ?? 0) + receipt.amount_minor);
    }

    return {
      invoices: rows.map((row) => ({ ...summary(row), bookingId: row.booking_id })),
      receivedThisMonth: Array.from(received, ([currency, amount]) => ({ currency, amount }))
        .sort((a, b) => a.currency.localeCompare(b.currency)),
    };
  } catch (error) {
    console.error('Payments register unavailable:', error);
    return null;
  }
}

export async function bookingPaymentOverview(today: string) {
  const who = await whoIsAsking();
  if (!who) return null;
  const startOfMonth = `${today.slice(0, 7)}-01`;

  try {
    const [invoices, receipts] = await Promise.all([
      readPaymentPages<SummaryRow>((from, to) => db.from('booking_invoices')
        .select(SUMMARY).eq('studio_id', who.studioId).is('voided_at', null)
        .order('number', { ascending: true }).range(from, to)),
      readPaymentPages<{ amount_minor: number; invoice: { currency: string } }>((from, to) => db.from('booking_payments')
        .select('amount_minor, invoice:booking_invoices!inner(currency)')
        .eq('studio_id', who.studioId).eq('invoice.studio_id', who.studioId)
        .is('voided_at', null).is('invoice.voided_at', null)
        .gte('received_on', startOfMonth).lte('received_on', today)
        .order('id').range(from, to)),
    ]);
    const balances = invoices.flatMap((row) => {
      const invoice = summary(row);
      const { balance, status } = invoiceBalance(invoice);
      return balance > 0 ? [{ number: invoice.number, clientName: invoice.clientName, currency: invoice.currency, balance, status }] : [];
    });
    const outstanding = new Map<string, number>();
    const received = new Map<string, number>();
    for (const { currency, balance } of balances) {
      outstanding.set(currency, (outstanding.get(currency) ?? 0) + balance);
    }
    for (const { amount_minor, invoice } of receipts) {
      received.set(invoice.currency, (received.get(invoice.currency) ?? 0) + amount_minor);
    }
    return {
      outstanding: Array.from(outstanding).sort(([a], [b]) => a.localeCompare(b)),
      received: Array.from(received).sort(([a], [b]) => a.localeCompare(b)),
      invoiceCount: balances.length,
      oldest: balances.slice(0, 3),
    };
  } catch (error) {
    console.error('Booking payment overview unavailable:', error);
    return null;
  }
}

export async function bookingBilling(bookingId: string): Promise<BookingBilling | null> {
  const who = await whoIsAsking();
  if (!who) return null;

  const [booking, invoices, org, submittedSelections] = await Promise.all([
    db.from('bookings')
      .select(`accepted_at, requested_at, declined_at, updated_at, pictures_total, packages:booking_packages(${BOOKING_PACKAGE_COLUMNS})`)
      .eq('studio_id', who.studioId).eq('id', bookingId)
      .eq('packages.studio_id', who.studioId)
      .order('position', { referencedTable: 'packages' }).maybeSingle(),
    db.from('booking_invoices')
      .select(STUDIO_INVOICE)
      .eq('studio_id', who.studioId).eq('booking_id', bookingId)
      .order('number', { ascending: false })
      .order('received_on', { referencedTable: 'payments', ascending: false })
      .order('recorded_at', { referencedTable: 'payments', ascending: false }),
    db.from('studios').select('currency').eq('id', who.studioId).maybeSingle(),
    db.from('galleries')
      .select('id')
      .eq('studio_id', who.studioId).eq('booking_id', bookingId),
  ]);

  if (booking.error || invoices.error) {
    console.error('Booking billing unavailable:', booking.error?.code, invoices.error?.code);
    return null;
  }
  if (!booking.data) return null;

  const row = booking.data as unknown as {
    accepted_at: string | null; requested_at: string | null; declined_at: string | null;
    updated_at: string; pictures_total: number | null; packages: BookingPackageRow[];
  };
  const packages = row.packages.map(bookedPackageOf);
  const galleryIds = ((submittedSelections.data ?? []) as { id: string }[]).map((gallery) => gallery.id);
  const selectedFileIds = new Set<string>();
  if (galleryIds.length > 0) {
    const { data: collections, error: collectionsError } = await db.from('gallery_collections')
      .select('id')
      .eq('studio_id', who.studioId)
      .eq('kind', 'selection')
      .not('submitted_at', 'is', null)
      .in('gallery_id', galleryIds);
    if (collectionsError) {
      console.error('Booking billing unavailable:', collectionsError.code, collectionsError.message);
      return null;
    }
    const collectionIds = ((collections ?? []) as { id: string }[]).map((collection) => collection.id);
    if (collectionIds.length > 0) {
      const { data: items, error: itemsError } = await db.from('gallery_collection_files')
        .select('file_id')
        .eq('studio_id', who.studioId)
        .in('collection_id', collectionIds);
      if (itemsError) {
        console.error('Booking billing unavailable:', itemsError.code, itemsError.message);
        return null;
      }
      const itemFileIds = [...new Set(
        ((items ?? []) as { file_id: string }[]).map((item) => item.file_id),
      )];
      if (itemFileIds.length > 0) {
        const { data: files, error: filesError } = await db.from('files')
          .select('id')
          .eq('studio_id', who.studioId)
          .in('id', itemFileIds)
          .like('mime_type', 'image/%');
        if (filesError) {
          console.error('Booking billing unavailable:', filesError.code, filesError.message);
          return null;
        }
        for (const file of (files ?? []) as { id: string }[]) {
          selectedFileIds.add(file.id);
        }
      }
    }

    const { data: hubRequests, error: hubError } = await db.from('gallery_hub_requests')
      .select('id')
      .eq('studio_id', who.studioId)
      .eq('purpose', 'selection')
      .in('gallery_id', galleryIds);
    if (hubError) {
      console.error('Booking billing unavailable:', hubError.code, hubError.message);
      return null;
    }
    const hubRequestIds = ((hubRequests ?? []) as { id: string }[]).map((request) => request.id);
    if (hubRequestIds.length > 0) {
      const { data: members, error: membersError } = await db.from('gallery_hub_members')
        .select('id')
        .eq('studio_id', who.studioId)
        .not('submitted_at', 'is', null)
        .in('request_id', hubRequestIds);
      if (membersError) {
        console.error('Booking billing unavailable:', membersError.code, membersError.message);
        return null;
      }
      const memberIds = ((members ?? []) as { id: string }[]).map((member) => member.id);
      if (memberIds.length > 0) {
        const { data: hubItems, error: hubItemsError } = await db.from('gallery_hub_selections')
          .select('file_id')
          .eq('studio_id', who.studioId)
          .in('member_id', memberIds);
        if (hubItemsError) {
          console.error('Booking billing unavailable:', hubItemsError.code, hubItemsError.message);
          return null;
        }
        const hubFileIds = [...new Set(
          ((hubItems ?? []) as { file_id: string }[]).map((item) => item.file_id),
        )];
        if (hubFileIds.length > 0) {
          const { data: hubFiles, error: hubFilesError } = await db.from('files')
            .select('id')
            .eq('studio_id', who.studioId)
            .in('id', hubFileIds)
            .like('mime_type', 'image/%');
          if (hubFilesError) {
            console.error('Booking billing unavailable:', hubFilesError.code, hubFilesError.message);
            return null;
          }
          for (const file of (hubFiles ?? []) as { id: string }[]) {
            selectedFileIds.add(file.id);
          }
        }
      }
    }
  }
  return {
    confirmed: row.accepted_at !== null,
    packageRevision: row.updated_at,
    canEditPackages: !row.declined_at && Boolean(row.accepted_at || row.requested_at),
    packages,
    price: priceForInvoice(packages, (org.data as { currency: string | null } | null)?.currency ?? null),
    invoices: ((invoices.data ?? []) as unknown as StudioInvoiceRow[]).map(studioInvoice),
    picturesTotal: row.pictures_total,
    selectedPictures: selectedFileIds.size,
    billedAdditionalPictures: ((invoices.data ?? []) as unknown as StudioInvoiceRow[])
      .filter((invoice) => invoice.voided_at === null)
      .reduce((sum, invoice) => sum + (invoice.additional_pictures ?? 0), 0),
  };
}

export async function bookingInvoiceDetails(number: number): Promise<(BookingInvoice & { bookingId: string }) | null> {
  const who = await whoIsAsking();
  if (!who || !Number.isSafeInteger(number) || number < 1) return null;

  const { data, error } = await db.from('booking_invoices')
    .select(`${STUDIO_INVOICE}, booking_id`)
    .eq('studio_id', who.studioId).eq('number', number)
    .order('received_on', { referencedTable: 'payments', ascending: false })
    .order('recorded_at', { referencedTable: 'payments', ascending: false })
    .maybeSingle();

  if (error) {
    console.error('Invoice details unavailable:', error.code);
    throw new Error('Invoice details unavailable');
  }
  if (!data) return null;

  const row = data as unknown as StudioInvoiceRow & { booking_id: string };
  return { ...studioInvoice(row), bookingId: row.booking_id };
}

/** The studio reads the original billed person's history, even after booking edits. */
export async function clientInvoices(clientId: string): Promise<ClientInvoice[] | null> {
  const who = await whoIsAsking();
  if (!who || !INVOICE_TOKEN.test(clientId)) return null;

  const { data, error } = await db.from('booking_invoices')
    .select(`${SUMMARY}, booking_id, share_token, ${RECEIPTS}`)
    .eq('studio_id', who.studioId).eq('client_id', clientId)
    .is('payments.voided_at', null)
    .order('number', { ascending: false })
    .order('received_on', { referencedTable: 'payments', ascending: false })
    .order('recorded_at', { referencedTable: 'payments', ascending: false });

  if (error) {
    console.error('Client invoices unavailable:', error.code);
    return null;
  }

  const rows = data as unknown as (SummaryRow & {
    booking_id: string; share_token: string; payments: ReceiptRow[];
  })[];
  return rows.map((row) => ({
    ...summary(row), bookingId: row.booking_id, shareToken: row.share_token,
    payments: row.payments.map(receiptPayment),
  }));
}

/** The private link confers access to one invoice and its recorded receipts. */
export async function sharedInvoice(token: string, paymentId?: string): Promise<SharedInvoice | null> {
  if (!INVOICE_TOKEN.test(token) || (paymentId !== undefined && !INVOICE_TOKEN.test(paymentId))) return null;
  const query = db.from('booking_invoices')
    .select(`${TERMS}, studio:studios(name), ${RECEIPTS}`)
    .eq('share_token', token)
    .is('payments.voided_at', null)
    .order('received_on', { referencedTable: 'payments', ascending: false })
    .order('recorded_at', { referencedTable: 'payments', ascending: false });
  if (paymentId) query.eq('payments.id', paymentId);

  const { data, error } = await query.maybeSingle();

  if (error) {
    console.error('Shared invoice unavailable:', error.code);
    throw new Error('Invoice unavailable');
  }
  if (!data) return null;

  const row = data as unknown as TermsRow & { studio: { name: string }; payments: ReceiptRow[] };
  return { ...terms(row), studioName: row.studio.name, payments: row.payments.map(receiptPayment) };
}
