import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { amendBooking, bookingsHeld, createBooking, readBooking } from '@/weave/bookings/actions';
import { theCalendar } from '@/weave/calendar/actions';

vi.hoisted(async () => {
  if (!globalThis.WebSocket) {
    const { default: WebSocket } = await import('ws');
    vi.stubGlobal('WebSocket', WebSocket);
  }
});
vi.mock('@/weave/studio', () => ({ whoIsAsking: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/weave/people/avatarStorage', () => ({ avatarUrls: vi.fn() }));
vi.mock('@/weave/packages/accepting', () => ({ galleryForAcceptedJob: vi.fn() }));
vi.mock('@/weave/packages/promised', () => ({ questionsForPackage: vi.fn() }));
vi.mock('@/weave/bookings/packageQueries', () => ({ bookingPackageChoices: vi.fn() }));

const studioIds: string[] = [];
afterAll(async () => {
  if (studioIds.length) await db.from('studios').delete().in('id', studioIds).throwOnError();
  vi.unstubAllGlobals();
});

async function studioWithActor(name: string) {
  const { data: studio } = await db.from('studios').insert({ name })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: name, systemRole: 'owner',
  });
  return { studioId: studio.id, actorId: actor.id };
}

it('a booking is for several dated occasions, everywhere occasions are read', async () => {
  const { studioId, actorId } = await studioWithActor('Booking occasions test');

  /* A day that does not exist refuses the booking outright. */
  const refusedId = randomUUID();
  expect(await createBooking({
    bookingId: refusedId, clientName: 'Refused Client', clientPhone: '+2348012345678',
    occasions: [{ occasion: 'Wedding', occasionOn: '2026-02-30' }],
  })).toEqual({ problem: 'Enter a valid occasion date.' });
  const { count: refusedCount } = await db.from('bookings')
    .select('id', { count: 'exact', head: true }).eq('id', refusedId);
  expect(refusedCount).toBe(0);

  /* Taken for an engagement and a wedding, plus an undated reception; the
   * blank row entered between them is not an occasion and is not kept. */
  const bookingId = randomUUID();
  expect(await createBooking({
    bookingId, clientName: 'Occasions Client', clientPhone: '+2348012345678',
    on: '2026-06-14',
    occasions: [
      { occasion: 'Engagement', occasionOn: '2026-06-02' },
      { occasion: '', occasionOn: '' },
      { occasion: 'Wedding', occasionOn: '2026-06-14' },
      { occasion: 'Reception', occasionOn: null },
    ],
  })).toEqual({ id: bookingId });

  const expected = [
    { occasion: 'Engagement', occasionOn: '2026-06-02' },
    { occasion: 'Wedding', occasionOn: '2026-06-14' },
    { occasion: 'Reception', occasionOn: null },
  ];
  expect((await readBooking(bookingId))?.occasions).toEqual(expected);
  expect((await bookingsHeld()).find((b) => b.id === bookingId)?.occasions).toEqual(expected);

  /* The calendar: the engagement on its own day, the shoot carrying every
   * occasion word on the wedding day, and no second wedding line beside it. */
  const entries = await theCalendar('2026-06-01', '2026-06-30');
  expect(entries).toContainEqual(expect.objectContaining({
    kind: 'occasion', on: '2026-06-02', what: 'Engagement', href: `/bookings/${bookingId}`,
  }));
  expect(entries).toContainEqual(expect.objectContaining({
    kind: 'shoot', on: '2026-06-14', what: 'Engagement · Wedding · Reception', href: `/bookings/${bookingId}`,
  }));
  expect(entries.filter((e) => e.kind === 'occasion' && e.on === '2026-06-14')).toEqual([]);

  /* An invoice with no package lines falls back to the first occasion word. */
  await db.rpc('issue_booking_invoice', {
    p_studio_id: studioId, p_booking_id: bookingId, p_actor_id: actorId,
    p_description: 'Ignored for a first invoice', p_currency: 'NGN',
    p_total_minor: 100_000, p_deposit_minor: null, p_instructions: null,
  }).throwOnError();
  const { data: invoice } = await db.from('booking_invoices').select('description')
    .eq('studio_id', studioId).eq('booking_id', bookingId).single().throwOnError();
  expect(invoice.description).toBe('Engagement');

  /* The list can be replaced whole, moved, and cleared again. */
  await amendBooking({
    bookingId,
    occasions: [{ occasion: 'Anniversary', occasionOn: '2027-01-10' }],
  });
  expect((await readBooking(bookingId))?.occasions).toEqual([
    { occasion: 'Anniversary', occasionOn: '2027-01-10' },
  ]);
  await expect(amendBooking({
    bookingId, occasions: [{ occasion: 'Wedding', occasionOn: 'not-a-date' }],
  })).rejects.toThrow('Enter a valid occasion date');
  await amendBooking({ bookingId, occasions: [] });
  expect((await readBooking(bookingId))?.occasions).toEqual([]);

  /* Another studio cannot read this booking or its occasions. */
  const other = await studioWithActor('Booking occasions other test');
  expect(other.studioId).not.toBe(studioId);
  expect(await readBooking(bookingId)).toBeNull();
  expect((await bookingsHeld()).map((b) => b.id)).not.toContain(bookingId);
});
