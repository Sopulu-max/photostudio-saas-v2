'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';

/**
 * Who is on a booking, and what they do on it.
 *
 * `weave.crew` is two ids and nothing else — the booking and the person —
 * because that is what an edge is. What somebody DOES is on the person:
 * Chidi is a photographer whichever booking Chidi is on.
 *
 * Drawn ONLY from the people the studio employs. The crew picker once offered
 * every row in `weave.people`, which is a studio's clients and its gallery
 * visitors as well as its staff, so a studio could put its own customer on a
 * shoot. `joined_at` is what separates them, and it is read here.
 */

/** Somebody who works here, who could be put on a booking. */
export type Mate = {
  personId: string;
  name: string;
  /** Their configured position titles, in the order taken. Empty until one is held. */
  positions: string[];
};

/** Somebody who IS on a booking. The role comes with them, off their record. */
export type OnIt = Mate;

/** Position titles by person, in the order the positions were taken. */
async function titlesByPerson(studioId: string, personIds: string[]): Promise<Map<string, string[]>> {
  const byPerson = new Map<string, string[]>();
  if (personIds.length === 0) return byPerson;
  const { data, error } = await db.from('people_positions')
    .select('person_id, position:positions(title)')
    .eq('studio_id', studioId)
    .in('person_id', personIds)
    .order('created_at', { ascending: true });
  if (error) {
    console.error('Failed to read team positions:', error);
    return byPerson;
  }
  for (const row of (data ?? []) as unknown as {
    person_id: string; position: { title: string } | null;
  }[]) {
    const title = row.position?.title;
    if (!title) continue;
    const list = byPerson.get(row.person_id) ?? [];
    /* One tag per title on a crew line, however many departments confer it. */
    if (!list.includes(title)) list.push(title);
    byPerson.set(row.person_id, list);
  }
  return byPerson;
}

async function teamOf(studioId: string): Promise<Mate[]> {
  const { data, error } = await db.from('people')
    .select('id, name')
    .eq('studio_id', studioId)
    .not('joined_at', 'is', null)
    .is('left_at', null)
    .is('suspended_at', null)
    .order('joined_at', { ascending: true });

  if (error) {
    console.error('Failed to read the team:', error);
    return [];
  }
  const people = (data ?? []) as unknown as { id: string; name: string }[];
  const titles = await titlesByPerson(studioId, people.map((p) => p.id));
  /* Configured positions supersede the legacy free-text role. */
  return people.map((p) => ({ personId: p.id, name: p.name, positions: titles.get(p.id) ?? [] }));
}

/** Who works here. For a booking that does not exist yet. */
export async function whoCouldBeOnIt(): Promise<Mate[]> {
  const who = await whoIsAsking();
  if (!who) return [];
  return teamOf(who.studioId);
}

/** Who is on this booking, in the order they were put on it. */
export async function crewFor(bookingId: string): Promise<OnIt[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('crew')
    .select('person_id, person:people(name)')
    .eq('studio_id', who.studioId)
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to read who is on the booking:', error);
    return [];
  }

  const rows = (data ?? []) as unknown as {
    person_id: string;
    person: { name: string } | null;
  }[];
  const titles = await titlesByPerson(who.studioId, rows.map((row) => row.person_id));
  return rows.map((row) => ({
    personId: row.person_id,
    name: row.person?.name ?? 'Somebody',
    positions: titles.get(row.person_id) ?? [],
  }));
}

/**
 * Put somebody on a booking.
 *
 * Checked rather than trusted: the ids arrive from a browser and a server
 * action is a public endpoint. The booking must be this studio's, and the
 * person must WORK here — `weave.people` holds a studio's clients too, so
 * without this a crafted request could put a client on a shoot.
 */
export async function putOnBooking(input: {
  bookingId: string;
  personId: string;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const { data: booking } = await db.from('bookings')
    .select('id').eq('id', input.bookingId).eq('studio_id', who.studioId).maybeSingle();
  if (!booking) throw new Error('That booking is not in this studio');

  const { data: mate } = await db.from('people')
    .select('id').eq('id', input.personId).eq('studio_id', who.studioId)
    .not('joined_at', 'is', null).is('left_at', null).is('suspended_at', null)
    .maybeSingle();
  if (!mate) throw new Error('Only somebody who works here can be put on a booking');

  /*
   * What somebody does on the booking is their position, held on their
   * record and changed in Team — never written here, where a booking form
   * would silently rewrite what they are.
   */

  const { error } = await db.from('crew').insert({
    studio_id: who.studioId,
    booking_id: input.bookingId,
    person_id: input.personId,
  });
  /* 23505: already on it. Saying so beats a silent no-op. */
  if (error) {
    if (error.code === '23505') throw new Error('They are already on this booking');
    console.error('Failed to put somebody on the booking:', error);
    throw new Error('Could not do that');
  }

  revalidatePath('/bookings');
  revalidatePath('/dashboard');
  revalidatePath(`/bookings/${input.bookingId}`);
}

/** Take somebody off a booking. */
export async function takeOffBooking(input: {
  bookingId: string;
  personId: string;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const { error } = await db.from('crew').delete()
    .eq('studio_id', who.studioId)
    .eq('booking_id', input.bookingId)
    .eq('person_id', input.personId);

  if (error) {
    console.error('Failed to take somebody off the booking:', error);
    throw new Error('Could not do that');
  }

  revalidatePath('/bookings');
  revalidatePath('/dashboard');
  revalidatePath(`/bookings/${input.bookingId}`);
}
