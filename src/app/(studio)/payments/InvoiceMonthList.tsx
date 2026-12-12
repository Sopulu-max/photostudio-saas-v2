import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { money } from '@/weave/store/shape';
import { amountsOf, groupByMonth } from '@/weave/payments/register';
import type { InvoiceSummary } from '@/weave/payments/shape';
import { InvoiceStatusTag } from './InvoiceStatusTag';

const issuedDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});

function countWord(n: number): string {
  return `${n} ${n === 1 ? 'invoice' : 'invoices'}`;
}

function InvoiceRow({ invoice }: { invoice: InvoiceSummary }) {
  const { balance } = amountsOf(invoice);
  const headline = balance > 0
    ? `${money(balance, invoice.currency)} due`
    : money(invoice.totalMinor, invoice.currency);

  return (
    <li>
      <Link className="q-payments-row q-plain-link" href={`/payments/${invoice.number}`}>
        <span className="q-payments-row-main">
          <strong>Invoice {invoice.number} · {invoice.clientName ?? 'No client name'}</strong>
          <span className="q-payments-row-desc">{invoice.description}</span>
          <span className="q-payments-row-meta">
            Issued <time dateTime={invoice.issuedAt}>{issuedDay.format(new Date(invoice.issuedAt))}</time>
            {invoice.receivedMinor > 0 && !invoice.voidedAt && (
              <> · {money(invoice.receivedMinor, invoice.currency)} received</>
            )}
          </span>
        </span>
        <span className="q-payments-row-amount">
          <strong>{headline}</strong>
          {balance > 0 && invoice.receivedMinor > 0 && (
            <span>of {money(invoice.totalMinor, invoice.currency)}</span>
          )}
        </span>
        <InvoiceStatusTag invoice={invoice} />
        <span className="q-payments-row-open">
          <ArrowUpRight size={16} aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

/**
 * Invoices by issued month: the month is stated once per group, rows below
 * carry only their own facts — both amounts, never one disguised as the other.
 */
export function InvoiceMonthList({ invoices }: { invoices: InvoiceSummary[] }) {
  const months = groupByMonth(invoices);

  return (
    <div className="q-payments-months">
      {months.map((month) => (
        <section key={month.key} aria-labelledby={`payments-${month.key}`}>
          <div className="q-payments-month-heading">
            <h3 id={`payments-${month.key}`}>{month.label}</h3>
            <span>{countWord(month.invoices.length)}</span>
          </div>
          <ul className="q-payments-rows">
            {month.invoices.map((invoice) => (
              <InvoiceRow key={invoice.number} invoice={invoice} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
