import Link from 'next/link';
import { money } from '@/weave/store/shape';
import { amountsOf, boardColumns, type PaymentsSort } from '@/weave/payments/register';
import type { InvoiceSummary } from '@/weave/payments/shape';
import { InvoiceStatusTag } from './InvoiceStatusTag';

const issuedDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function InvoiceCard({ invoice }: { invoice: InvoiceSummary }) {
  const { balance } = amountsOf(invoice);

  return (
    <article className="q-card q-payments-card">
      <Link className="q-plain-link" href={`/payments/${invoice.number}`}>
        <strong className="q-payments-card-title">
          Invoice {invoice.number} · {invoice.clientName ?? 'No client name'}
        </strong>
      </Link>
      <Link className="q-card-what q-plain-link" href={`/payments/${invoice.number}`}>
        {invoice.description}
      </Link>
      <p className="q-card-when">
        <time dateTime={invoice.issuedAt}>{issuedDay.format(new Date(invoice.issuedAt))}</time>
        {' · '}
        {balance > 0 ? `${money(balance, invoice.currency)} due` : money(invoice.totalMinor, invoice.currency)}
        {invoice.receivedMinor > 0 && !invoice.voidedAt && (
          <> · {money(invoice.receivedMinor, invoice.currency)} received</>
        )}
      </p>
      <InvoiceStatusTag invoice={invoice} />
    </article>
  );
}

export function InvoiceBoard({ invoices, sort }: {
  invoices: InvoiceSummary[];
  sort: PaymentsSort;
}) {
  const columns = boardColumns(invoices, sort);

  return (
    <div className="q-board q-payments-board">
      <div className="q-board-cols">
        {columns.map((column) => (
          <section key={column.status} className="q-board-col" aria-labelledby={`payments-board-${column.status}`}>
            <div className="q-board-head">
              <div className="q-board-head-top">
                <span className="q-payments-status-dot" data-status={column.status} aria-hidden="true" />
                <h2 id={`payments-board-${column.status}`} className="q-board-word">{column.label}</h2>
                <span className="q-board-n">{column.invoices.length}</span>
              </div>
            </div>
            <div className="q-board-stack">
              {column.invoices.length === 0
                ? <p className="q-payments-board-empty">No invoices</p>
                : column.invoices.map((invoice) => <InvoiceCard key={invoice.number} invoice={invoice} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
