import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { PersonAvatar } from '@/components/PersonAvatar';
import { money } from '@/weave/store/shape';
import { sayClient, type Client } from '@/weave/clients/shape';
import { groupByLetter } from '@/weave/clients/register';

const sinceDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function countWord(n: number): string {
  return `${n} ${n === 1 ? 'client' : 'clients'}`;
}

function contactLine(client: Client): string | null {
  const parts = [client.email, client.phone].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function ClientRow({ client, faceUrl }: { client: Client; faceUrl: string | null }) {
  const contact = contactLine(client);
  return (
    <li>
      <Link className="q-clients-row q-plain-link" href={`/clients/${client.id}`}>
        <PersonAvatar name={client.name} url={faceUrl} />
        <span className="q-clients-row-main">
          <strong>{client.name}</strong>
          <span className={contact ? 'q-clients-row-contact' : 'q-clients-row-contact q-clients-row-absent'}>
            {contact ?? 'No contact details'}
          </span>
          <span className="q-clients-row-meta">
            {sayClient(client)}
            {' · '}
            {client.bookings} {client.bookings === 1 ? 'booking' : 'bookings'}
            {' · since '}
            <time dateTime={client.since}>{sinceDay.format(new Date(client.since))}</time>
          </span>
        </span>
        {client.spent > 0 && (
          <span className="q-clients-row-spent">{money(client.spent, client.currency)}</span>
        )}
        <span className="q-clients-row-open">
          <ArrowUpRight size={16} aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

/**
 * The directory: people findable by name, in A–Z groups when sorted by
 * name, one flat list under any other sort. Contact details sit on the row
 * because reaching the person is the point of the page.
 */
export function ClientDirectory({ clients, faces, grouped }: {
  clients: Client[];
  faces: Record<string, string | null>;
  grouped: boolean;
}) {
  if (!grouped) {
    return (
      <ul className="q-clients-rows q-clients-rows-flat" aria-label="Clients">
        {clients.map((client) => (
          <ClientRow key={client.id} client={client} faceUrl={faces[client.id] ?? null} />
        ))}
      </ul>
    );
  }

  const groups = groupByLetter(clients);

  return (
    <div className="q-clients-groups">
      {groups.map((group) => (
        <section key={group.letter} aria-labelledby={`clients-letter-${group.letter}`}>
          <div className="q-clients-group-heading">
            <h3 id={`clients-letter-${group.letter}`}>{group.letter}</h3>
            <span>{countWord(group.clients.length)}</span>
          </div>
          <ul className="q-clients-rows">
            {group.clients.map((client) => (
              <ClientRow key={client.id} client={client} faceUrl={faces[client.id] ?? null} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
