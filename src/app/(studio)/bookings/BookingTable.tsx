import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { sayTurn, type BookingListEntry } from '@/weave/bookings/shape';
import { bookingDateFacts, occasionText, type DateField, type RegisterSort } from '@/weave/bookings/register';
import { BookingStagePicker } from './BookingStagePicker';

type Column = {
  label: string;
  /** The sort this header stands for, when it stands for one. */
  sort?: RegisterSort;
  /** Clicking the header again reverses it, when reversal means something. */
  toggle?: RegisterSort;
};

const columns: Column[] = [
  { label: 'Client', sort: 'client' },
  { label: 'Occasion' },
  { label: 'Date', sort: 'soonest', toggle: 'latest' },
  { label: 'Status', sort: 'status' },
  { label: 'Turn' },
];

function SortArrow({ active, descending }: { active: boolean; descending: boolean }) {
  if (!active) return null;
  const Icon = descending ? ArrowDown : ArrowUp;
  return <Icon className="q-bookings-sort-arrow" size={12} aria-hidden="true" />;
}

export function BookingTable({ bookings, sort, dateField, onSort }: {
  bookings: BookingListEntry[];
  sort: RegisterSort;
  dateField: DateField;
  onSort: (sort: RegisterSort) => void;
}) {
  const isActive = (column: Column) =>
    column.sort !== undefined && (sort === column.sort || sort === column.toggle);

  return (
    <div className="q-bookings-table-wrap">
      <table className="q-bookings-table">
        <thead>
          <tr>
            {columns.map((column) => {
              const active = isActive(column);
              const descending = active && column.toggle !== undefined && sort === column.toggle;
              return (
                <th
                  key={column.label}
                  scope="col"
                  aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}
                >
                  {column.sort ? (
                    <button
                      type="button"
                      className="q-bookings-th-sort"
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
          {bookings.map((booking) => {
            const name = booking.clientName ?? 'No client';
            return (
              <tr key={booking.id}>
                <td>
                  <Link className="q-bookings-client q-bookings-cell-link q-plain-link" href={`/bookings/${booking.id}`}>
                    <PersonAvatar name={booking.clientName ?? '?'} url={booking.avatarUrl} />
                    <strong className="q-bookings-client-name">{name}</strong>
                  </Link>
                </td>
                <td>
                  <Link className="q-bookings-cell-link q-plain-link q-bookings-occasion" href={`/bookings/${booking.id}`}>
                    {occasionText(booking)}
                  </Link>
                </td>
                <td>
                  <Link className="q-bookings-cell-link q-plain-link q-bookings-date-facts" href={`/bookings/${booking.id}`}>
                    {bookingDateFacts(booking).map((fact) => (
                      <span
                        key={`${fact.field}-${fact.label}`}
                        className="q-bookings-date-fact"
                        data-matched={dateField === 'any' || dateField === fact.field ? true : undefined}
                      >
                        {fact.label}
                      </span>
                    ))}
                  </Link>
                </td>
                <td>
                  <span className="q-bookings-status">
                    <BookingStagePicker bookingId={booking.id} stage={booking.stage} compact />
                  </span>
                </td>
                <td className="q-bookings-turn-text">{sayTurn(booking.turn)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
