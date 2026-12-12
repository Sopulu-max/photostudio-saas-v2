'use client';

import { Search, Wallet, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { INVOICE_STATUSES, type InvoiceStatus, type InvoiceSummary } from '@/weave/payments/shape';
import {
  applyPaymentsFilters, hasActiveFilters, statusCounts,
  type PaymentsFilters, type PaymentsSort,
} from '@/weave/payments/register';
import { InvoiceBoard } from './InvoiceBoard';
import { InvoiceMonthList } from './InvoiceMonthList';
import { InvoiceTable } from './InvoiceTable';

const pageSize = 24;

type DisplayView = 'issued' | 'table' | 'board';

const displayViews: { id: DisplayView; label: string }[] = [
  { id: 'issued', label: 'Issued' },
  { id: 'table', label: 'Table' },
  { id: 'board', label: 'Board' },
];

const sortOptions: { value: PaymentsSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'due', label: 'Highest due' },
  { value: 'total', label: 'Highest total' },
  { value: 'client', label: 'Client A–Z' },
];

export function PaymentsRegister({ invoices }: { invoices: InvoiceSummary[] }) {
  const [statuses, setStatuses] = useState<InvoiceStatus[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<PaymentsSort>('newest');
  const [display, setDisplay] = useState<DisplayView>('issued');
  const [limit, setLimit] = useState(pageSize);

  const filters = useMemo<PaymentsFilters>(
    () => ({ statuses, query, sort }),
    [statuses, query, sort],
  );
  const counts = useMemo(() => statusCounts(invoices, filters), [invoices, filters]);
  const matches = useMemo(() => applyPaymentsFilters(invoices, filters), [invoices, filters]);
  const filtered = hasActiveFilters(filters);

  const visible = display === 'board' ? matches : matches.slice(0, limit);

  function resetLimit() {
    setLimit(pageSize);
  }

  function toggleStatus(status: InvoiceStatus) {
    setStatuses((prev) => (prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]));
    resetLimit();
  }

  function clearFilters() {
    setStatuses([]);
    setQuery('');
    resetLimit();
  }

  return (
    <section aria-label="Invoice register" className="q-payments-register">
      <div className="q-payments-toolbar">
        <div className="q-payments-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search invoices"
            placeholder="Search client, description, invoice number"
            value={query}
            onChange={(event) => { setQuery(event.target.value); resetLimit(); }}
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); resetLimit(); }}>
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="q-payments-toolbar-end">
          <label className="q-payments-sort">
            <span className="q-payments-facet-label">Sort</span>
            <select
              className="q-input q-input-sm q-payments-sort-select"
              aria-label="Sort invoices"
              value={sort}
              onChange={(event) => { setSort(event.target.value as PaymentsSort); resetLimit(); }}
            >
              {sortOptions.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <div className="q-seg" role="group" aria-label="View">
            {displayViews.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={display === id ? 'q-seg-pick q-seg-on' : 'q-seg-pick'}
                aria-pressed={display === id}
                onClick={() => setDisplay(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {filtered && (
            <button type="button" className="q-btn q-btn-ghost q-btn-sm" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="q-payments-toolbar q-payments-toolbar-facets">
        <div className="q-payments-facet">
          <span className="q-payments-facet-label">Status</span>
          <div role="group" aria-label="Status filters" className="q-payments-status-chips">
            {INVOICE_STATUSES.map(({ value, label }) => (
              <button
                type="button"
                key={value}
                className="q-payments-status-chip"
                data-status={value}
                aria-pressed={statuses.includes(value)}
                aria-label={`${label}, ${counts[value]} invoices`}
                onClick={() => toggleStatus(value)}
              >
                <span className="q-payments-status-dot" data-status={value} aria-hidden="true" />
                {label}
                <span className="q-payments-count">{counts[value]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="q-payments-empty" role="status">
          {invoices.length === 0
            ? <Wallet size={26} strokeWidth={1.5} aria-hidden="true" />
            : <Search size={26} strokeWidth={1.5} aria-hidden="true" />}
          <p>{invoices.length === 0 ? 'No booking invoices' : 'No matching invoices'}</p>
          {invoices.length === 0 && <p className="q-meta">Issue an invoice from a confirmed booking.</p>}
          {filtered && (
            <button className="q-btn q-btn-ghost q-btn-sm" type="button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : display === 'issued' ? (
        <InvoiceMonthList invoices={visible} />
      ) : display === 'table' ? (
        <InvoiceTable invoices={visible} sort={sort} onSort={(next) => { setSort(next); resetLimit(); }} />
      ) : (
        <InvoiceBoard invoices={matches} sort={sort} />
      )}

      {display !== 'board' && matches.length > limit && (
        <div className="q-payments-more">
          <span>{Math.min(limit, matches.length)} of {matches.length} invoices</span>
          <button className="q-btn q-btn-secondary q-btn-sm" type="button" onClick={() => setLimit(limit + pageSize)}>
            Show more
          </button>
        </div>
      )}
    </section>
  );
}
