'use client';

import { CalendarMinus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  BOOKING_STAGES, BOOKING_TURNS,
  type BookingListEntry, type BookingStage, type Turn,
} from '@/weave/bookings/shape';
import {
  DATE_FIELDS, DATE_RANGE_PRESETS, applyRegisterFilters, domainFacets, facetCounts, hasActiveFilters, occasionFacets,
  type DateField, type DateRangePreset, type RegisterFilters, type RegisterSort,
} from '@/weave/bookings/register';
import { BookingAgenda } from './BookingAgenda';
import { BookingTable } from './BookingTable';
import { BookingBoard } from './BookingBoard';

const pageSize = 24;

type DisplayView = 'agenda' | 'table' | 'board';

const displayViews: { id: DisplayView; label: string }[] = [
  { id: 'agenda', label: 'Agenda' },
  { id: 'table', label: 'Table' },
  { id: 'board', label: 'Board' },
];

const sortOptions: { value: RegisterSort; label: string }[] = [
  { value: 'soonest', label: 'Soonest' },
  { value: 'latest', label: 'Latest' },
  { value: 'client', label: 'Client A–Z' },
  { value: 'status', label: 'Status' },
  { value: 'recent', label: 'Recently added' },
];

export function BookingList({ bookings, today }: { bookings: BookingListEntry[]; today: string }) {
  const [stages, setStages] = useState<BookingStage[]>([]);
  const [turn, setTurn] = useState<Turn | 'all'>('all');
  const [occasions, setOccasions] = useState<string[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RegisterSort>('soonest');
  const [display, setDisplay] = useState<DisplayView>('agenda');
  const [limit, setLimit] = useState(pageSize);
  const [dateField, setDateField] = useState<DateField>('scheduled');
  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [undatedOnly, setUndatedOnly] = useState(false);

  const filters = useMemo<RegisterFilters>(
    () => ({
      schedule: 'all', stages, turn, occasions, domains, query, sort,
      dateField, dateRange, dateFrom, dateTo, undatedOnly,
    }),
    [stages, turn, occasions, domains, query, sort, dateField, dateRange, dateFrom, dateTo, undatedOnly],
  );
  const counts = useMemo(() => facetCounts(bookings, filters, today), [bookings, filters, today]);
  const occasionChips = useMemo(() => occasionFacets(bookings, filters, today), [bookings, filters, today]);
  const domainChips = useMemo(() => domainFacets(bookings, filters, today), [bookings, filters, today]);
  const matches = useMemo(() => applyRegisterFilters(bookings, filters, today), [bookings, filters, today]);
  const filtered = hasActiveFilters(filters);

  const visible = display === 'board' ? matches : matches.slice(0, limit);

  function resetLimit() {
    setLimit(pageSize);
  }

  function toggleStage(stage: BookingStage) {
    setStages((prev) => (prev.includes(stage) ? prev.filter((s) => s !== stage) : [...prev, stage]));
    resetLimit();
  }

  function toggleOccasion(key: string) {
    setOccasions((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
    resetLimit();
  }

  function toggleDomain(key: string) {
    setDomains((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
    resetLimit();
  }

  function pickDateRange(preset: DateRangePreset) {
    setDateRange(preset);
    setUndatedOnly(false);
    resetLimit();
  }

  function pickUndated() {
    setUndatedOnly((prev) => !prev);
    resetLimit();
  }

  function clearFilters() {
    setStages([]);
    setTurn('all');
    setOccasions([]);
    setDomains([]);
    setQuery('');
    setDateRange('all');
    setDateFrom('');
    setDateTo('');
    setUndatedOnly(false);
    setDateField('scheduled');
    resetLimit();
  }

  return (
    <section aria-label="Booking list" className="q-bookings-register">
      <div className="q-bookings-toolbar q-bookings-toolbar-dates">
        <div className="q-bookings-facet q-bookings-dates-facet">
          <span className="q-bookings-facet-label">Dates</span>
          <div role="group" aria-label="Which dates to filter by" className="q-seg q-bookings-date-fields">
            {DATE_FIELDS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={dateField === value ? 'q-seg-pick q-seg-on' : 'q-seg-pick'}
                aria-pressed={dateField === value}
                onClick={() => { setDateField(value); resetLimit(); }}
              >
                {label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Date range" className="q-bookings-filters q-bookings-date-presets">
            {DATE_RANGE_PRESETS.map(({ value, label }) => (
              <button
                type="button" key={value}
                aria-pressed={!undatedOnly && dateRange === value}
                aria-label={`${label}, ${counts.dates[value]} bookings`}
                onClick={() => pickDateRange(value)}
              >
                {label}<span className="q-bookings-count">{counts.dates[value]}</span>
              </button>
            ))}
            <button
              type="button"
              aria-pressed={undatedOnly}
              aria-label={`No date set, ${counts.undated} bookings`}
              onClick={pickUndated}
            >
              No date set<span className="q-bookings-count">{counts.undated}</span>
            </button>
          </div>
          {dateRange === 'custom' && !undatedOnly && (
            <div className="q-bookings-date-custom">
              <label className="q-bookings-sort">
                <span className="q-bookings-facet-label">From</span>
                <input
                  type="date" className="q-input q-input-sm"
                  aria-label="Dates from"
                  value={dateFrom}
                  onChange={(event) => { setDateFrom(event.target.value); resetLimit(); }}
                />
              </label>
              <label className="q-bookings-sort">
                <span className="q-bookings-facet-label">To</span>
                <input
                  type="date" className="q-input q-input-sm"
                  aria-label="Dates to"
                  value={dateTo}
                  onChange={(event) => { setDateTo(event.target.value); resetLimit(); }}
                />
              </label>
            </div>
          )}
        </div>

        <div className="q-bookings-toolbar-end">
          <label className="q-bookings-sort">
            <span className="q-bookings-facet-label">Sort</span>
            <select
              className="q-input q-input-sm q-bookings-sort-select"
              aria-label="Sort bookings"
              value={sort}
              onChange={(event) => { setSort(event.target.value as RegisterSort); resetLimit(); }}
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

      <div className="q-bookings-toolbar q-bookings-toolbar-search">
        <p className="q-bookings-result-count" role="status">
          {matches.length} {matches.length === 1 ? 'booking' : 'bookings'}
          {filtered ? ' matching' : ''}
        </p>
        <div className="q-bookings-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search bookings"
            placeholder="Search client, occasion, status"
            value={query}
            onChange={(event) => { setQuery(event.target.value); resetLimit(); }} />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); resetLimit(); }}>
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="q-bookings-toolbar q-bookings-toolbar-facets">
        <div className="q-bookings-facet">
          <span className="q-bookings-facet-label">Status</span>
          <div role="group" aria-label="Status filters" className="q-bookings-stage-chips">
            {BOOKING_STAGES.map(({ value, label }) => (
              <button
                type="button" key={value}
                className="q-bookings-stage-chip"
                data-status={value}
                aria-pressed={stages.includes(value)}
                aria-label={`${label}, ${counts.stages[value]} bookings`}
                onClick={() => toggleStage(value)}
              >
                <span className="q-bookings-stage-dot" data-status={value} aria-hidden="true" />
                {label}
                <span className="q-bookings-count">{counts.stages[value]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="q-bookings-facet">
          <span className="q-bookings-facet-label">Turn</span>
          <div role="group" aria-label="Turn filters" className="q-bookings-filters">
            <button
              type="button"
              aria-pressed={turn === 'all'}
              onClick={() => { setTurn('all'); resetLimit(); }}
            >
              All<span className="q-bookings-count">{counts.turns.us + counts.turns.them + counts.turns.scheduled + counts.turns.done}</span>
            </button>
            {BOOKING_TURNS.map(({ value, label }) => (
              <button
                type="button" key={value}
                aria-pressed={turn === value}
                onClick={() => { setTurn(value); resetLimit(); }}
              >
                {label}<span className="q-bookings-count">{counts.turns[value]}</span>
              </button>
            ))}
          </div>
        </div>

        {domainChips.length > 0 && (
          <div className="q-bookings-facet">
            <span className="q-bookings-facet-label">Domain</span>
            <div role="group" aria-label="Domain filters" className="q-bookings-filters">
              {domainChips.map(({ key, label }) => (
                <button
                  type="button" key={key}
                  aria-pressed={domains.includes(key)}
                  aria-label={`${label}, ${counts.domains[key] ?? 0} bookings`}
                  onClick={() => toggleDomain(key)}
                >
                  {label}<span className="q-bookings-count">{counts.domains[key] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {occasionChips.length > 0 && (
          <div className="q-bookings-facet">
            <span className="q-bookings-facet-label">Occasion</span>
            <div role="group" aria-label="Occasion filters" className="q-bookings-filters">
              {occasionChips.map(({ key, label }) => (
                <button
                  type="button" key={key || 'none'}
                  aria-pressed={occasions.includes(key)}
                  aria-label={`${label}, ${counts.occasions[key] ?? 0} bookings`}
                  onClick={() => toggleOccasion(key)}
                >
                  {label}<span className="q-bookings-count">{counts.occasions[key] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {matches.length === 0 ? (
        <div className="q-bookings-empty" role="status">
          {bookings.length === 0
            ? <CalendarMinus size={26} strokeWidth={1.5} aria-hidden="true" />
            : <Search size={26} strokeWidth={1.5} aria-hidden="true" />}
          <p>{bookings.length === 0 ? 'No bookings' : 'No matching bookings'}</p>
          {filtered && (
            <button className="q-btn q-btn-ghost q-btn-sm" type="button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : display === 'agenda' ? (
        <BookingAgenda bookings={visible} today={today} showPast />
      ) : display === 'table' ? (
        <BookingTable bookings={visible} sort={sort} dateField={dateField} onSort={(next) => { setSort(next); resetLimit(); }} />
      ) : (
        <BookingBoard bookings={matches} sort={sort} dateField={dateField} />
      )}

      {display !== 'board' && matches.length > limit && (
        <div className="q-bookings-more">
          <span>{Math.min(limit, matches.length)} of {matches.length} bookings</span>
          <button className="q-btn q-btn-secondary q-btn-sm" type="button" onClick={() => setLimit(limit + pageSize)}>
            Show more
          </button>
        </div>
      )}
    </section>
  );
}
