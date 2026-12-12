import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { money } from '@/weave/store/shape';
import { amountsOf, type PaymentsSort } from '@/weave/payments/register';
import type { InvoiceSummary } from '@/weave/payments/shape';
import { InvoiceStatusTag } from './InvoiceStatusTag';

const issuedDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

type Column = {
  label: string;
  sort?: PaymentsSort;
  toggle?: PaymentsSort;
};

const columns: Column[] = [
  { label: 'Invoice' },
  { label: 'Client', sort: 'client' },
  { label: 'Issued', sort: 'newest', toggle: 'oldest' },
  { label: 'Total', sort: 'total' },
  { label: 'Due', sort: 'due' },
  { label: 'Status' },
];

function SortArrow({ active, descending }: { active: boolean; descending: boolean }) {
  if (!active) return null;
  const Icon = descending ? ArrowDown : ArrowUp;
  return <Icon className="q-payments-sort-arrow" size={12} aria-hidden="true" />;
}

export function InvoiceTable({ invoices, sort, onSort }: {
  invoices: InvoiceSummary[];
  sort: PaymentsSort;
  onSort: (sort: PaymentsSort) => void;
}) {
  const isActive = (column: Column) =>
    column.sort !== undefined && (sort === column.sort || sort === column.toggle);

  return (
    <div className="q-payments-table-wrap">
      <table className="q-payments-table">
        <thead>
          <tr>
            {columns.map((column) => {
              const active = isActive(column);
              const descending = active && column.toggle !== undefined && sort === column.sort;
              return (
                <th
                  key={column.label}
                  scope="col"
                  aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}
                >
                  {column.sort ? (
                    <button
                      type="button"
                      className="q-payments-th-sort"
                      aria-label={`Sort by ${column.label.toLowerCase()}`}
                      onClick={() => onSort(active && column.toggle ? column.toggle : column.sort!)}
                    >
                      {column.label}
                      <SortArrow active={active} descending={descending} />
                    </button>
                  ) : column.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => {
            const { balance } = amountsOf(invoice);
            return (
              <tr key={invoice.number}>
                <td>
                  <Link className="q-payments-cell-link q-plain-link" href={`/payments/${invoice.number}`}>
                    <strong>Invoice {invoice.number}</strong>
                  </Link>
                </td>
                <td>
                  <Link className="q-payments-cell-link q-plain-link" href={`/payments/${invoice.number}`}>
                    <span className="q-payments-cell-main">
                      <strong>{invoice.clientName ?? 'No client name'}</strong>
                      <span>{invoice.description}</span>
                    </span>
                  </Link>
                </td>
                <td>
                  <Link className="q-payments-cell-link q-plain-link" href={`/payments/${invoice.number}`}>
                    <time dateTime={invoice.issuedAt}>{issuedDay.format(new Date(invoice.issuedAt))}</time>
                  </Link>
                </td>
                <td>
                  <Link className="q-payments-cell-link q-plain-link" href={`/payments/${invoice.number}`}>
                    {money(invoice.totalMinor, invoice.currency)}
                  </Link>
                </td>
                <td>
                  <Link className="q-payments-cell-link q-plain-link" href={`/payments/${invoice.number}`}>
                    {balance > 0 ? money(balance, invoice.currency) : '—'}
                  </Link>
                </td>
                <td>
                  <InvoiceStatusTag invoice={invoice} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
