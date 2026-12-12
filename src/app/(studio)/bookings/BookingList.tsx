'use client';

import Link from 'next/link';
import { ArrowUpRight, CalendarMinus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { sayWhen, type BookingListEntry } from '@/weave/bookings/shape';
import { BookingStagePicker } from './BookingStagePicker';

const views = [
  { id: 'all', label: 'All bookings' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'unscheduled', label: 'Unscheduled' },
  { id: 'past', label: 'Past' },
] as const;
type View = (typeof views)[number]['id'];

const monthHeading = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthShort = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const pageSize = 24;

function BookingRow({ booking, today }: { booking: BookingListEntry; today: string }) {
  const name = booking.clientName ?? 'No client';
  const date = booking.on ? new Date(`${booking.on}T00:00:00Z`) : null;
  const time = booking.at?.slice(0, 5);

  return (
    <li className="q-bookings-item">
      <Link className="q-bookings-client q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`}>
          <PersonAvatar name={booking.clientName ?? '?'} url={booking.avatarUrl} />
          <strong className="q-bookings-client-name">{name}</strong>
      </Link>
      <Link className="q-bookings-occasion q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`}>
        {booking.occasion ?? booking.wants ?? 'No occasion given'}
      </Link>
      <span className="q-bookings-status">
        <BookingStagePicker bookingId={booking.id} stage={booking.stage} compact />
      </span>
      <Link className="q-bookings-when q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`}>
          {date && booking.on ? (
            <time className="q-bookings-date" data-today={booking.on === today || undefined}
              dateTime={time ? `${booking.on}T${time}` : booking.on}
              aria-label={sayWhen(booking.on, booking.at)}>
              <span className="q-bookings-date-mark" aria-hidden="true">
                <span>{date.getUTCDate()}</span>
                <small>{monthShort.format(date)}</small>
              </span>
              <span className="q-bookings-date-detail" aria-hidden="true">
                <span>{booking.on === today ? 'Today' : weekday.format(date)}</span>
                <span>{time ?? 'Time not set'}</span>
              </span>
            </time>
          ) : (
            <span className="q-bookings-undated">
              <CalendarMinus size={17} aria-hidden="true" /> No date set
            </span>
          )}
      </Link>
      <Link className="q-bookings-open q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`} aria-label={`Open booking for ${name}`}>
        <ArrowUpRight size={17} aria-hidden="true" />
      </Link>
    </li>
  );
}

export function BookingList({ bookings, today }: { bookings: BookingListEntry[]; today: string }) {
  const [view, setView] = useState<View>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const bySchedule = {
    upcoming: bookings.filter((booking) => booking.on && booking.on >= today),
    unscheduled: bookings.filter((booking) => !booking.on),
    past: bookings.filter((booking) => booking.on && booking.on < today).reverse(),
  };
  const lists = {
    all: [...bySchedule.upcoming, ...bySchedule.unscheduled, ...bySchedule.past],
    ...bySchedule,
  };
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = lists[view].filter((booking) => {
    const searchable = [booking.clientName, booking.occasion, booking.wants].filter(Boolean).join(' ').toLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
  const groups = new Map<string, { label: string; past: boolean; bookings: BookingListEntry[] }>();

  for (const booking of matches.slice(0, limit)) {
    const month = booking.on?.slice(0, 7);
    const past = !!booking.on && booking.on < today;
    const key = month ? `${past ? 'past' : 'upcoming'}-${month}` : 'unscheduled';
    const group = groups.get(key);
    if (group) group.bookings.push(booking);
    else groups.set(key, {
      label: month ? monthHeading.format(new Date(`${month}-01T00:00:00Z`)) : 'Unscheduled',
      past,
      bookings: [booking],
    });
  }

  function search(value: string) {
    setQuery(value);
    setLimit(pageSize);
  }

  return (
    <section aria-label="Booking list" className="q-bookings-register">
      <div className="q-bookings-toolbar">
        <div role="group" aria-label="Schedule filters" className="q-bookings-filters">
          {views.map(({ id, label }) => (
            <button type="button" key={id} aria-pressed={view === id} onClick={() => { setView(id); setLimit(pageSize); }}>
              {label}<span className="q-bookings-count">{lists[id].length}</span>
            </button>
          ))}
        </div>
        <div className="q-bookings-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search clients or occasions" placeholder="Search clients or occasions"
            value={query} onChange={(event) => search(event.target.value)} />
          {query && <button type="button" aria-label="Clear search" onClick={() => search('')}><X size={15} aria-hidden="true" /></button>}
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="q-bookings-empty" role="status">
          {terms.length ? <Search size={26} strokeWidth={1.5} aria-hidden="true" /> : <CalendarMinus size={26} strokeWidth={1.5} aria-hidden="true" />}
          <p>{terms.length ? 'No matching bookings'
            : view === 'all' ? 'No bookings' : `No ${view} bookings`}</p>
          {terms.length > 0 && <button className="q-btn q-btn-ghost q-btn-sm" type="button" onClick={() => search('')}>Clear search</button>}
        </div>
      ) : (
        <>
          <div className="q-bookings-columns" aria-hidden="true">
            <span>Client</span><span>Occasion</span><span>Status</span><span>Schedule</span>
          </div>
          {Array.from(groups.entries(), ([key, group]) => (
            <section className="q-bookings-month" key={key} aria-labelledby={`bookings-${key}`}>
              <div className="q-bookings-month-heading">
                <h2 id={`bookings-${key}`}>{group.label}</h2>
                {view === 'all' && group.past && <span>Past</span>}
              </div>
              <ul className="q-bookings-rows">
                {group.bookings.map((booking) => <BookingRow key={booking.id} booking={booking} today={today} />)}
              </ul>
            </section>
          ))}
          {matches.length > limit && (
            <div className="q-bookings-more">
              <span>{limit} of {matches.length} bookings</span>
              <button className="q-btn q-btn-secondary q-btn-sm" type="button" onClick={() => setLimit(limit + pageSize)}>
                Show more
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
