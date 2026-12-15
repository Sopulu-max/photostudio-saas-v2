import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { amendBooking, bookingsHeld, createBooking, readBooking } from '@/weave/bookings/actions';
import { requestAsAsked } from '@/weave/bookings/requests';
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

it('a booking carries the day its work is promised, everywhere a date is read', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Delivery date test' })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Delivery date test', systemRole: 'owner',
  });

  /* A day that does not exist refuses the booking outright. */
  const refusedId = randomUUID();
  expect(await createBooking({
    bookingId: refusedId, clientName: 'Refused Client', clientPhone: '+2348012345678',
    deliveryDate: '2026-02-30',
  })).toEqual({ problem: 'Enter a valid delivery date.' });
  const { count: refusedCount } = await db.from('bookings')
    .select('id', { count: 'exact', head: true }).eq('id', refusedId);
  expect(refusedCount).toBe(0);

  /* Taken with a promise attached. */
  const bookingId = randomUUID();
  expect(await createBooking({
    bookingId, clientName: 'Delivery Client', clientPhone: '+2348012345678',
    occasions: [{ occasion: 'Wedding', occasionOn: null }], on: '2026-12-20', deliveryDate: '2026-12-30',
  })).toEqual({ id: bookingId });
  expect((await readBooking(bookingId))?.deliveryDate).toBe('2026-12-30');
  expect((await bookingsHeld()).find((b) => b.id === bookingId)?.deliveryDate).toBe('2026-12-30');

  /* The calendar carries it as its own commitment, on its own day. */
  const entries = await theCalendar('2026-12-01', '2026-12-31');
  expect(entries).toContainEqual(expect.objectContaining({
    kind: 'delivery', on: '2026-12-30', href: `/bookings/${bookingId}`,
  }));

  /* Promises can be moved, and can be withdrawn entirely. */
  await amendBooking({ bookingId, deliveryDate: '2027-01-05' });
  expect((await readBooking(bookingId))?.deliveryDate).toBe('2027-01-05');
  await amendBooking({ bookingId, deliveryDate: null });
  expect((await readBooking(bookingId))?.deliveryDate).toBeNull();
  await expect(amendBooking({ bookingId, deliveryDate: 'not-a-date' }))
    .rejects.toThrow('Enter a valid delivery date');

  /* The client reads the same promise on their request page. */
  const token = randomUUID();
  const { data: client } = await db.from('people').insert({
    studio_id: studio.id, name: 'Requesting Client',
  }).select('id').single().throwOnError();
  const { data: request } = await db.from('bookings').insert({
    studio_id: studio.id, client_id: client.id, request_token: token,
    requested_at: '2026-12-01T09:00:00Z', accepted_at: '2026-12-02T09:00:00Z',
    wants: 'Wedding photography', delivery_date: '2026-12-31',
  }).select('id').single().throwOnError();
  expect(request.id).toBeTruthy();
  const asked = await requestAsAsked(token);
  expect(asked?.answer).toBe('taken');
  expect(asked?.deliveryDate).toBe('2026-12-31');
});
