'use client';

import { useRef, useState, useTransition, type FormEvent } from 'react';
import { InvoiceAmounts } from '@/components/InvoiceAmounts';
import { InvoiceFields, PaymentFields } from '@/components/InvoiceFields';
import { InvoicePaymentHistory } from '@/components/InvoicePaymentHistory';
import { PackageLines } from '@/components/PackageLines';
import { issueInvoice, recordPayment, voidInvoice, voidPayment } from '@/weave/payments/actions';
import { extraPictures, invoiceBalance, invoiceStatusKey, sayExtraPictures, sayInvoiceStatus, type BookingBilling } from '@/weave/payments/shape';

type Panel = 'issue' | 'additional' | null;
type Confirm =
  | { kind: 'invoice'; invoiceId: string }
  | { kind: 'payment'; invoiceId: string; id: string };
type Result = Awaited<ReturnType<typeof issueInvoice>>;

export function BookingPayments({ bookingId, billing, origin, today }: {
  bookingId: string;
  billing: BookingBilling | null;
  origin: string;
  today: string;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [recordFor, setRecordFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [working, start] = useTransition();
  const paymentKey = useRef<string | null>(null);
  const invoices = billing?.invoices ?? [];
  /* Newest first from the query; the booking reads oldest first. */
  const activeInvoices = invoices.filter((invoice) => invoice.voidedAt === null).reverse();
  const archived = invoices.filter((invoice) => invoice.voidedAt !== null);
  const additionalCurrency = activeInvoices[0]?.currency ?? null;
  const picturesAgreed = billing?.picturesTotal ?? null;
  const picturesSelected = billing?.selectedPictures ?? 0;
  const picturesBilled = billing?.billedAdditionalPictures ?? 0;
  const picturesExtra = extraPictures(picturesAgreed, picturesSelected, picturesBilled);

  const open = (next: Panel) => {
    setPanel(next);
    setRecordFor(null);
    setConfirm(null);
    setProblem(null);
    setNotice(null);
  };

  const openRecord = (invoiceId: string) => {
    paymentKey.current = null;
    setPanel(null);
    setRecordFor(invoiceId);
    setConfirm(null);
    setProblem(null);
    setNotice(null);
  };

  const run = (write: () => Promise<Result>, message: string) => {
    setProblem(null);
    setNotice(null);
    start(async () => {
      try {
        const result = await write();
        if (!result.ok) {
          setProblem(result.problem);
          return;
        }
        paymentKey.current = null;
        setPanel(null);
        setRecordFor(null);
        setConfirm(null);
        setNotice(message);
      } catch {
        setProblem('Could not save the payment record. Try again.');
      }
    });
  };

  const onIssue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(() => issueInvoice(bookingId, form), 'Invoice issued.');
  };

  const onRecord = (invoiceId: string) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = paymentKey.current ?? crypto.randomUUID();
    paymentKey.current = id;
    run(() => recordPayment(bookingId, invoiceId, id, form), 'Payment recorded.');
  };

  const copyLink = async (url: string) => {
    setProblem(null);
    setNotice(null);
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Invoice link copied.');
    } catch {
      setProblem('Could not copy the link. Open the invoice to copy its address.');
    }
  };

  const price = billing?.price;
  const headingStatus = activeInvoices.length === 1
    ? invoiceBalance(activeInvoices[0]).status
    : activeInvoices.length > 1
      ? `${activeInvoices.length} active invoices`
      : null;

  return (
    <section className="q-card q-stack q-stack-sm q-dashboard-target q-booking-section" id="booking-payments" aria-labelledby="booking-payments-heading">
      <div className="q-row q-row-between">
        <h2 className="q-section-title" id="booking-payments-heading">Payments</h2>
        {headingStatus && <span className="q-meta">{headingStatus}</span>}
      </div>
      {billing === null && <p className="q-note q-note-bad">Booking payments unavailable</p>}
      {billing && !billing.confirmed && <p className="q-empty">Invoice available once the booking is confirmed</p>}
      {billing?.confirmed && activeInvoices.length === 0 && price?.source === 'unavailable' && <p className="q-empty">{price.problem}</p>}
      {billing?.confirmed && activeInvoices.length === 0 && price?.source !== 'unavailable' && panel !== 'issue' && (
        <div className="q-row q-row-between">
          <p className="q-empty">No active invoice</p>
          <button className="q-btn q-btn-primary q-btn-sm" type="button" onClick={() => open('issue')}>
            Issue invoice
          </button>
        </div>
      )}
      {billing?.confirmed && activeInvoices.length === 0 && price && price.source !== 'unavailable' && panel === 'issue' && (
        <form className="q-stack q-stack-sm" onSubmit={onIssue}>
          <InvoiceFields price={price} packageLines={billing.packages} disabled={working} />
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
              {working ? 'Issuing invoice' : 'Issue invoice'}
            </button>
            <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={working} onClick={() => open(null)}>Cancel</button>
          </div>
        </form>
      )}

      {activeInvoices.map((active) => {
        const totals = invoiceBalance(active);
        const invoicePath = `/invoice/${active.shareToken}`;
        const recording = recordFor === active.id && totals.balance > 0;
        return (
          <div key={active.id} className="q-stack q-stack-xs q-booking-invoice">
            <div className="q-stack q-stack-xs">
              <div className="q-row q-row-between">
                <strong className="q-strong">Invoice {active.number} · {active.currency}</strong>
                <span className="q-invoice-status" data-status={invoiceStatusKey(active)}>
                  {sayInvoiceStatus(invoiceStatusKey(active))}
                </span>
              </div>
              {active.packageLines.length === 0 && <span className="q-meta q-invoice-text">{active.description}</span>}
            </div>
            {active.packageLines.length > 0 && <PackageLines lines={active.packageLines} currency={active.currency} />}
            <InvoiceAmounts invoice={active} packageLines={active.packageLines} />
            <div className="q-row q-row-sm">
              {totals.balance > 0 && !recording && (
                <button className="q-btn q-btn-primary q-btn-sm" type="button" onClick={() => openRecord(active.id)} disabled={working}>
                  Record payment
                </button>
              )}
              <a className="q-btn q-btn-secondary q-btn-xs" href={invoicePath} target="_blank" rel="noopener noreferrer">
                View invoice
              </a>
              <button className="q-btn q-btn-ghost q-btn-xs" type="button" onClick={() => void copyLink(`${origin}${invoicePath}`)}>
                Copy invoice link
              </button>
            </div>
            {recording && (
              <form className="q-stack q-stack-sm q-invoice-form" onSubmit={onRecord(active.id)}>
                <PaymentFields currency={active.currency} maxMinor={totals.balance} today={today} disabled={working} />
                <div className="q-row q-row-sm">
                  <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
                    {working ? 'Recording payment' : 'Save payment'}
                  </button>
                  <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={working} onClick={() => open(null)}>Cancel</button>
                </div>
              </form>
            )}
            <section className="q-stack q-stack-xs">
              <h3 className="q-reading">Payment history</h3>
              <InvoicePaymentHistory invoice={active} busy={working}
                onVoid={(id) => { open(null); setConfirm({ kind: 'payment', invoiceId: active.id, id }); }} />
            </section>
            {active.receivedMinor === 0 && confirm?.kind !== 'invoice' && (
              <div className="q-row">
                <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={working}
                  onClick={() => { open(null); setConfirm({ kind: 'invoice', invoiceId: active.id }); }}>
                  Void invoice
                </button>
              </div>
            )}
            {confirm && confirm.invoiceId === active.id && (
              <div className="q-stack q-stack-xs q-invoice-form">
                <p className="q-note">{confirm.kind === 'invoice'
                  ? 'Void this invoice? The recorded invoice stays in the booking history.'
                  : 'Void this entry? The balance will change. This action does not send a refund.'}</p>
                <div className="q-row q-row-sm">
                  <button className="q-btn q-btn-secondary q-btn-xs" type="button" disabled={working}
                    onClick={() => confirm.kind === 'invoice'
                      ? run(() => voidInvoice(bookingId, active.id), 'Invoice voided.')
                      : run(() => voidPayment(bookingId, active.id, confirm.id), 'Payment entry voided.')}>
                    Confirm void
                  </button>
                  <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={working} onClick={() => open(null)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {billing?.confirmed && activeInvoices.length > 0 && panel !== 'additional' && (
        <div className="q-stack q-stack-xs">
          <p className="q-meta">
            {picturesAgreed === null
              ? 'Total number of pictures agreed is not recorded for this booking.'
              : `${picturesAgreed} pictures agreed · ${picturesSelected} selected${picturesBilled > 0 ? ` · ${picturesBilled} already billed` : ''}${picturesExtra > 0 ? ` · ${sayExtraPictures(picturesExtra)}` : ''}`}
          </p>
          <div className="q-row">
            <button
              className="q-btn q-btn-secondary q-btn-sm" type="button" disabled={working || picturesExtra < 1}
              onClick={() => open('additional')}
            >
              Bill additional pictures
            </button>
          </div>
        </div>
      )}
      {billing?.confirmed && activeInvoices.length > 0 && panel === 'additional' && additionalCurrency && (
        <form className="q-stack q-stack-sm" onSubmit={onIssue} aria-labelledby="additional-billing-heading">
          <h3 className="q-reading" id="additional-billing-heading">Bill additional pictures</h3>
          <p className="q-meta">
            {`${picturesAgreed} pictures agreed · ${picturesSelected} selected · ${sayExtraPictures(picturesExtra)}.`}
          </p>
          <div className="q-invoice-fields">
            <label className="q-field">
              <span className="q-label">Amount ({additionalCurrency})</span>
              <input className="q-input" type="number" name="total" min="0.01" step="0.01" required disabled={working} />
            </label>
            <label className="q-field">
              <span className="q-label">Deposit amount (optional)</span>
              <input className="q-input" type="number" name="deposit" min="0.01" step="0.01" disabled={working} />
            </label>
            <input type="hidden" name="currency" value={additionalCurrency} />
          </div>
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
              {working ? 'Issuing invoice' : 'Issue invoice'}
            </button>
            <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={working} onClick={() => open(null)}>Cancel</button>
          </div>
        </form>
      )}

      {archived.length > 0 && (
        <details className="q-stack q-stack-xs">
          <summary className="q-meta">Voided invoices ({archived.length})</summary>
          <ul className="q-invoice-history">
            {archived.map((invoice) => (
              <li className="q-stack q-stack-xs q-invoice-form" key={invoice.id}>
                <strong className="q-strong">Invoice {invoice.number} · Voided</strong>
                {invoice.packageLines.length > 0
                  ? <PackageLines lines={invoice.packageLines} currency={invoice.currency} />
                  : <span className="q-meta q-invoice-text">{invoice.description}</span>}
                <InvoiceAmounts invoice={invoice} packageLines={invoice.packageLines} />
                <section className="q-stack q-stack-xs">
                  <h3 className="q-reading">Payment history</h3>
                  <InvoicePaymentHistory invoice={invoice} />
                </section>
              </li>
            ))}
          </ul>
        </details>
      )}
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      {notice && <p className="q-note" role="status">{notice}</p>}
    </section>
  );
}
