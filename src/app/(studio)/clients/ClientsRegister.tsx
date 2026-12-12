'use client';

import { Search, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Client } from '@/weave/clients/shape';
import {
  applyClientsFilters, facetCounts, hasActiveFilters,
  type ClientsFilters, type ClientsSort,
} from '@/weave/clients/register';
import { ClientDirectory } from './ClientDirectory';
import { ClientTable } from './ClientTable';

const pageSize = 24;

type DisplayView = 'directory' | 'table';

const displayViews: { id: DisplayView; label: string }[] = [
  { id: 'directory', label: 'Directory' },
  { id: 'table', label: 'Table' },
];

const sortOptions: { value: ClientsSort; label: string }[] = [
  { value: 'name', label: 'Name A–Z' },
  { value: 'recent', label: 'Recently added' },
  { value: 'next', label: 'Next shoot' },
  { value: 'bookings', label: 'Most bookings' },
  { value: 'spent', label: 'Highest spent' },
];

export function ClientsRegister({ clients, faces }: {
  clients: Client[];
  faces: Record<string, string | null>;
}) {
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [missingPhone, setMissingPhone] = useState(false);
  const [missingEmail, setMissingEmail] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ClientsSort>('name');
  const [display, setDisplay] = useState<DisplayView>('directory');
  const [limit, setLimit] = useState(pageSize);

  const filters = useMemo<ClientsFilters>(
    () => ({ awaitingOnly, missingPhone, missingEmail, query, sort }),
    [awaitingOnly, missingPhone, missingEmail, query, sort],
  );
  const counts = useMemo(() => facetCounts(clients, filters), [clients, filters]);
  const matches = useMemo(() => applyClientsFilters(clients, filters), [clients, filters]);
  const filtered = hasActiveFilters(filters);

  const visible = matches.slice(0, limit);

  function resetLimit() {
    setLimit(pageSize);
  }

  function clearFilters() {
    setAwaitingOnly(false);
    setMissingPhone(false);
    setMissingEmail(false);
    setQuery('');
    resetLimit();
  }

  const facetChips: {
    label: string;
    count: number;
    pressed: boolean;
    toggle: () => void;
  }[] = [
    { label: 'Awaiting an answer', count: counts.awaiting, pressed: awaitingOnly, toggle: () => setAwaitingOnly((v) => !v) },
    { label: 'No phone', count: counts.missingPhone, pressed: missingPhone, toggle: () => setMissingPhone((v) => !v) },
    { label: 'No email', count: counts.missingEmail, pressed: missingEmail, toggle: () => setMissingEmail((v) => !v) },
  ];

  return (
    <section aria-label="Client register" className="q-clients-register">
      <div className="q-clients-toolbar">
        <div className="q-clients-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search clients"
            placeholder="Search name, email, phone"
            value={query}
            onChange={(event) => { setQuery(event.target.value); resetLimit(); }}
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); resetLimit(); }}>
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="q-clients-toolbar-end">
          <label className="q-clients-sort">
            <span className="q-clients-facet-label">Sort</span>
            <select
              className="q-input q-input-sm q-clients-sort-select"
              aria-label="Sort clients"
              value={sort}
              onChange={(event) => { setSort(event.target.value as ClientsSort); resetLimit(); }}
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

      <div className="q-clients-toolbar q-clients-toolbar-facets">
        <div className="q-clients-facet">
          <span className="q-clients-facet-label">Show</span>
          <div role="group" aria-label="Client filters" className="q-clients-filter-chips">
            {facetChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="q-clients-filter-chip"
                aria-pressed={chip.pressed}
                aria-label={`${chip.label}, ${chip.count} clients`}
                onClick={() => { chip.toggle(); resetLimit(); }}
              >
                {chip.label}
                <span className="q-clients-count">{chip.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="q-clients-empty" role="status">
          {clients.length === 0
            ? <Users size={26} strokeWidth={1.5} aria-hidden="true" />
            : <Search size={26} strokeWidth={1.5} aria-hidden="true" />}
          <p>{clients.length === 0 ? 'No clients' : 'No matching clients'}</p>
          {clients.length === 0 && (
            <p className="q-meta">A client is somebody a booking is for, so the first one arrives with the first booking.</p>
          )}
          {filtered && (
            <button className="q-btn q-btn-ghost q-btn-sm" type="button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : display === 'directory' ? (
        <ClientDirectory clients={visible} faces={faces} grouped={sort === 'name'} />
      ) : (
        <ClientTable clients={visible} faces={faces} sort={sort} onSort={(next) => { setSort(next); resetLimit(); }} />
      )}

      {matches.length > limit && (
        <div className="q-clients-more">
          <span>{Math.min(limit, matches.length)} of {matches.length} clients</span>
          <button className="q-btn q-btn-secondary q-btn-sm" type="button" onClick={() => setLimit(limit + pageSize)}>
            Show more
          </button>
        </div>
      )}
    </section>
  );
}
