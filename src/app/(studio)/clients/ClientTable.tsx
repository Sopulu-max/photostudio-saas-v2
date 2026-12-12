import Link from 'next/link';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { money } from '@/weave/store/shape';
import { sayClient, type Client } from '@/weave/clients/shape';
import type { ClientsSort } from '@/weave/clients/register';

const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

type Column = { label: string; sort?: ClientsSort; ascending?: boolean };

const columns: Column[] = [
  { label: 'Client', sort: 'name', ascending: true },
  { label: 'Standing' },
  { label: 'Bookings', sort: 'bookings' },
  { label: 'Next shoot' },
  { label: 'Last shot' },
  { label: 'Spent', sort: 'spent' },
];

function SortArrow({ active, ascending }: { active: boolean; ascending: boolean }) {
  if (!active) return null;
  const Icon = ascending ? ArrowUp : ArrowDown;
  return <Icon className="q-clients-sort-arrow" size={12} aria-hidden="true" />;
}

export function ClientTable({ clients, faces, sort, onSort }: {
  clients: Client[];
  faces: Record<string, string | null>;
  sort: ClientsSort;
  onSort: (sort: ClientsSort) => void;
}) {
  return (
    <div className="q-clients-table-wrap">
      <table className="q-clients-table">
        <thead>
          <tr>
            {columns.map((column) => {
              const active = column.sort !== undefined && sort === column.sort;
              return (
                <th key={column.label} scope="col" aria-sort={active ? (column.ascending ? 'ascending' : 'descending') : undefined}>
                  {column.sort ? (
                    <button
                      type="button"
                      className="q-clients-th-sort"
                      aria-label={`Sort by ${column.label.toLowerCase()}`}
                      onClick={() => onSort(column.sort!)}
                    >
                      {column.label}
                      <SortArrow active={active} ascending={column.ascending ?? false} />
                    </button>
                  ) : column.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {clients.map((client) => (
            <tr key={client.id}>
              <td>
                <Link className="q-clients-cell-link q-plain-link" href={`/clients/${client.id}`}>
                  <span className="q-clients-cell-client">
                    <PersonAvatar name={client.name} url={faces[client.id] ?? null} />
                    <span className="q-clients-cell-main">
                      <strong>{client.name}</strong>
                      <span>{client.email ?? client.phone ?? 'No contact details'}</span>
                    </span>
                  </span>
                </Link>
              </td>
              <td>
                <span className="q-clients-cell-standing">{sayClient(client)}</span>
              </td>
              <td>
                <Link className="q-clients-cell-link q-plain-link" href={`/clients/${client.id}`}>
                  {client.bookings}
                </Link>
              </td>
              <td>
                <Link className="q-clients-cell-link q-plain-link" href={`/clients/${client.id}`}>
                  {client.next
                    ? <time dateTime={client.next}>{day.format(new Date(`${client.next}T00:00:00Z`))}</time>
                    : '—'}
                </Link>
              </td>
              <td>
                <Link className="q-clients-cell-link q-plain-link" href={`/clients/${client.id}`}>
                  {client.last
                    ? <time dateTime={client.last}>{day.format(new Date(`${client.last}T00:00:00Z`))}</time>
                    : '—'}
                </Link>
              </td>
              <td>
                <Link className="q-clients-cell-link q-plain-link" href={`/clients/${client.id}`}>
                  {client.spent > 0 ? money(client.spent, client.currency) : '—'}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
