import 'server-only';

import { weave as db } from '@/weave/db';
import type { ClientMatch } from './shape';

function filterValue(pattern: string): string {
  // PostgREST's OR filter has its own quoting, in addition to regex escaping.
  return '"' + pattern.replace(/[\\"]/g, '\\$&') + '"';
}

export async function findBookingClients(studioId: string, term: string): Promise<ClientMatch[] | null> {
  const literal = filterValue(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const digits = term.replace(/\D/g, '');
  const phone = digits && /^[+\d\s().-]+$/.test(term)
    ? filterValue(digits.split('').join('[[:space:]().-]*'))
    : literal;

  const { data, error } = await db.from('people')
    .select('id, name, email, phone, bookings!inner(id)')
    .eq('studio_id', studioId)
    .eq('bookings.studio_id', studioId)
    .is('joined_at', null)
    .or(`name.imatch.${literal},email.imatch.${literal},phone.imatch.${phone}`)
    .order('name').order('id')
    .limit(1, { referencedTable: 'bookings' })
    .limit(10);

  if (error) {
    console.error('Booking client search unavailable:', error.code);
    return null;
  }
  return data.map(({ id, name, email, phone }) => ({ id, name, email, phone }));
}
