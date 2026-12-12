'use client';

import { CalendarMinus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  BOOKING_STAGES, BOOKING_TURNS,
  type BookingListEntry, type BookingStage, type Turn,
} from '@/weave/bookings/shape';
import {
  SCHEDULE_VIEWS, applyRegisterFilters, facetCounts, hasActiveFilters,
  type RegisterFilters, type RegisterSort, type ScheduleView,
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
  const [schedule, setSchedule] = useState<ScheduleView>('all');
  const [stages, setStages] = useState<BookingStage[]>([]);
  const [turn, setTurn] = useState<Turn | 'all'>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RegisterSort>('soonest');
  const [display, setDisplay] = useState<DisplayView>('agenda');
  const [limit, setLimit] = useState(pageSize);

  const filters = useMemo<RegisterFilters>(
    () => ({ schedule, stages, turn, query, sort }),
    [schedule, stages, turn, query, sort],
  );
  const counts = useMemo(() => facetCounts(bookings, filters, today), [bookings, filters, today]);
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

  function clearFilters() {
    setSchedule('all');
    setStages([]);
    setTurn('all');
    setQuery('');
    resetLimit();
  }

  return (
    <section aria-label="Booking list" className="q-bookings-register">
      <div className="q-bookings-toolbar">
        <div role="group" aria-label="Schedule filters" className="q-bookings-filters">
          {SCHEDULE_VIEWS.map(({ value, label }) => (
            <button
              type="button" key={value}
              aria-pressed={schedule === value}
              onClick={() => { setSchedule(value); resetLimit(); }}
            >
              {label}<span className="q-bookings-count">{counts.schedule[value]}</span>
            </button>
          ))}
        </div>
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
        <BookingAgenda bookings={visible} today={today} showPast={schedule === 'all'} />
      ) : display === 'table' ? (
        <BookingTable bookings={visible} sort={sort} onSort={(next) => { setSort(next); resetLimit(); }} />
      ) : (
        <BookingBoard bookings={matches} sort={sort} />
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
