import Link from 'next/link';
import { PersonAvatar } from '@/components/PersonAvatar';
import { sayWhen, type BookingListEntry } from '@/weave/bookings/shape';
import { boardColumns, occasionText, turnMarker, type DateField, type RegisterSort } from '@/weave/bookings/register';
import { BookingStagePicker } from './BookingStagePicker';

function BoardCard({ booking }: { booking: BookingListEntry }) {
  const name = booking.clientName ?? 'No client';
  const marker = turnMarker(booking);

  return (
    <article className="q-card q-bookings-card">
      <Link className="q-bookings-card-client q-plain-link" href={`/bookings/${booking.id}`}>
        <PersonAvatar name={booking.clientName ?? '?'} url={booking.avatarUrl} />
        <span className="q-card-name">{name}</span>
      </Link>
      <Link className="q-card-what q-plain-link" href={`/bookings/${booking.id}`}>
        {occasionText(booking)}
      </Link>
      <p className="q-card-when">
        {sayWhen(booking.on, booking.at)}
        {marker && <> · {marker}</>}
      </p>
      {booking.deliveryDate && (
        <p className="q-meta-sm">Delivery {sayWhen(booking.deliveryDate, null)}</p>
      )}
      <span className="q-bookings-status">
        <BookingStagePicker bookingId={booking.id} stage={booking.stage} compact />
      </span>
    </article>
  );
}

export function BookingBoard({ bookings, sort, dateField }: {
  bookings: BookingListEntry[];
  sort: RegisterSort;
  dateField: DateField;
}) {
  const columns = boardColumns(bookings, sort, dateField);

  return (
    <div className="q-board q-bookings-board">
      <div className="q-board-cols">
        {columns.map((column) => (
          <section key={column.stage} className="q-board-col" aria-labelledby={`board-${column.stage}`}>
            <div className="q-board-head">
              <div className="q-board-head-top">
                <span className="q-bookings-stage-dot" data-status={column.stage} aria-hidden="true" />
                <h2 id={`board-${column.stage}`} className="q-board-word">{column.label}</h2>
                <span className="q-board-n">{column.bookings.length}</span>
              </div>
            </div>
            <div className="q-board-stack">
              {column.bookings.length === 0
                ? <p className="q-bookings-board-empty">No bookings</p>
                : column.bookings.map((booking) => <BoardCard key={booking.id} booking={booking} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
