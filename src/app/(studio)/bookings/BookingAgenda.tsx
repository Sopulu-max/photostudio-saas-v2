import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { sayWhen, type BookingListEntry } from '@/weave/bookings/shape';
import { groupAgenda, occasionText, turnMarker, type AgendaDay } from '@/weave/bookings/register';
import { BookingStagePicker } from './BookingStagePicker';

const dayHeading = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
});

function countWord(n: number): string {
  return `${n} ${n === 1 ? 'booking' : 'bookings'}`;
}

function AgendaRow({ booking }: { booking: BookingListEntry }) {
  const name = booking.clientName ?? 'No client';
  const time = booking.at?.slice(0, 5);
  const marker = turnMarker(booking);

  return (
    <li className="q-bookings-agenda-row">
      <time
        className="q-bookings-time"
        data-empty={time ? undefined : true}
        dateTime={booking.on && time ? `${booking.on}T${time}` : booking.on ?? undefined}
      >
        {time ?? 'No time set'}
      </time>
      <Link className="q-bookings-client q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`}>
        <PersonAvatar name={booking.clientName ?? '?'} url={booking.avatarUrl} />
        <strong className="q-bookings-client-name">{name}</strong>
      </Link>
      <Link className="q-bookings-occasion q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`}>
        {occasionText(booking)}
      </Link>
      <span className="q-bookings-status">
        <BookingStagePicker bookingId={booking.id} stage={booking.stage} compact />
      </span>
      <span className="q-bookings-turn-cell">
        {marker && <span className="q-bookings-turn">{marker}</span>}
        {booking.deliveryDate && (
          <span className="q-meta-sm">Delivery {sayWhen(booking.deliveryDate, null)}</span>
        )}
      </span>
      <Link className="q-bookings-open q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`} aria-label={`Open booking for ${name}`}>
        <ArrowUpRight size={17} aria-hidden="true" />
      </Link>
    </li>
  );
}

function AgendaDayGroup({ day, today }: { day: AgendaDay; today: string }) {
  const rows = (
    <ul className="q-bookings-rows">
      {day.bookings.map((booking) => <AgendaRow key={booking.id} booking={booking} />)}
    </ul>
  );
  if (!day.on) return rows;

  const date = new Date(`${day.on}T00:00:00Z`);
  return (
    <section className="q-bookings-day" aria-label={dayHeading.format(date)}>
      <h3 className="q-bookings-day-heading">
        <Link className="q-bookings-day-link q-plain-link" href={`/calendar?d=${day.on}`}>
          {dayHeading.format(date)}
        </Link>
        {day.on === today && <span className="q-bookings-today">Today</span>}
        <span className="q-bookings-day-count">{countWord(day.bookings.length)}</span>
      </h3>
      {rows}
    </section>
  );
}

export function BookingAgenda({ bookings, today, showPast }: {
  bookings: BookingListEntry[];
  today: string;
  showPast: boolean;
}) {
  const months = groupAgenda(bookings, today);

  return (
    <div className="q-bookings-agenda">
      {months.map((month) => (
        <section className="q-bookings-month" key={month.key} aria-labelledby={`bookings-${month.key}`}>
          <div className="q-bookings-month-heading">
            <h2 id={`bookings-${month.key}`}>{month.label}</h2>
            {showPast && month.past && <span>Past</span>}
          </div>
          {month.days.map((day) => (
            <AgendaDayGroup key={day.on ?? 'none'} day={day} today={today} />
          ))}
        </section>
      ))}
    </div>
  );
}
