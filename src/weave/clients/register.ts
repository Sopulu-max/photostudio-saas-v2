import { sayClient, sayClientStanding, standingOf, type Client } from './shape';

/**
 * The clients directory, read two ways.
 *
 * A client list is a directory, not a pipeline: the job is to find a person
 * and reach them. So the readings here are directory-shaped — search by
 * name or contact detail, the gaps in contact details, and sorts by name,
 * recency, bookings or spend. Everything is pure, so it can be pinned by
 * tests without a browser, as the other registers are.
 */

export type ClientsSort = 'name' | 'recent' | 'next' | 'bookings' | 'spent';

export type ClientsFilters = {
  /** Only clients with a request still awaiting an answer. */
  awaitingOnly: boolean;
  /** Only clients with no phone number recorded. */
  missingPhone: boolean;
  /** Only clients with no email address recorded. */
  missingEmail: boolean;
  query: string;
  sort: ClientsSort;
};

type Facet = 'awaiting' | 'missingPhone' | 'missingEmail';

/** Every term must land somewhere: name, email, phone, or a word sayClient speaks. */
export function matchesSearch(client: Client, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [
    client.name, client.email, client.phone,
    sayClientStanding(standingOf(client)), sayClient(client),
  ].filter(Boolean).join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function filterClients(
  clients: Client[],
  filters: ClientsFilters,
  omit?: Facet,
): Client[] {
  return clients.filter((client) => {
    if (omit !== 'awaiting' && filters.awaitingOnly && client.waiting === 0) return false;
    if (omit !== 'missingPhone' && filters.missingPhone && client.phone) return false;
    if (omit !== 'missingEmail' && filters.missingEmail && client.email) return false;
    return matchesSearch(client, filters.query);
  });
}

export function hasActiveFilters(filters: ClientsFilters): boolean {
  return filters.awaitingOnly || filters.missingPhone || filters.missingEmail
    || filters.query.trim() !== '';
}

/**
 * Counts beside the filter chips: each counted with the other facets and
 * the search applied, so a count never promises rows already filtered out.
 */
export function facetCounts(
  clients: Client[],
  filters: ClientsFilters,
): { awaiting: number; missingPhone: number; missingEmail: number } {
  return {
    awaiting: filterClients(clients, filters, 'awaiting').filter((c) => c.waiting > 0).length,
    missingPhone: filterClients(clients, filters, 'missingPhone').filter((c) => !c.phone).length,
    missingEmail: filterClients(clients, filters, 'missingEmail').filter((c) => !c.email).length,
  };
}

function compareNext(a: Client, b: Client): number {
  if (a.next === null && b.next === null) return 0;
  if (a.next === null) return 1;
  if (b.next === null) return -1;
  return a.next.localeCompare(b.next);
}

/** One sort, applied wherever rows are ordered. Undated next shoots fall last. */
export function compareClients(a: Client, b: Client, sort: ClientsSort): number {
  switch (sort) {
    case 'recent':
      return b.since.localeCompare(a.since);
    case 'next':
      return compareNext(a, b) || a.name.localeCompare(b.name);
    case 'bookings':
      return b.bookings - a.bookings || a.name.localeCompare(b.name);
    case 'spent':
      return b.spent - a.spent || a.name.localeCompare(b.name);
    case 'name':
    default:
      return a.name.localeCompare(b.name) || b.since.localeCompare(a.since);
  }
}

export function sortClients(clients: Client[], sort: ClientsSort): Client[] {
  return [...clients].sort((a, b) => compareClients(a, b, sort));
}

export function applyClientsFilters(clients: Client[], filters: ClientsFilters): Client[] {
  return sortClients(filterClients(clients, filters), filters.sort);
}

export type LetterGroup = { letter: string; clients: Client[] };

/** Clients grouped by the first letter of their name, in the order they arrive. */
export function groupByLetter(clients: Client[]): LetterGroup[] {
  const groups = new Map<string, LetterGroup>();
  for (const client of clients) {
    const first = client.name.trim().charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '#';
    let group = groups.get(letter);
    if (!group) {
      group = { letter, clients: [] };
      groups.set(letter, group);
    }
    group.clients.push(client);
  }
  return [...groups.values()];
}
