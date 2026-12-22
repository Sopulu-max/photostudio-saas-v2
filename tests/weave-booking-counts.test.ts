import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { amendBooking, bookingsHeld, createBooking, readBooking } from '@/weave/bookings/actions';
import { sayCounts } from '@/weave/bookings/shape';
import { matchesSearch } from '@/weave/bookings/register';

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

it('a booking carries its outfits and pictures, and says them plainly', async () => {
  expect(sayCounts(null, null)).toBeNull();
  expect(sayCounts(1, 1)).toBe('1 outfit · 1 picture');
  expect(sayCounts(3, null)).toBe('3 outfits');
  expect(sayCounts(null, 40)).toBe('40 pictures');

  const { data: studio } = await db.from('studios').insert({ name: 'Booking counts test' })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Booking counts test', systemRole: 'owner',
  });

  /* Counts that are not whole numbers refuse the booking outright. */
  for (const bad of [
    { outfits: -1 }, { outfits: 1.5 }, { picturesTotal: -2 }, { picturesTotal: Number.NaN },
  ]) {
    const id = randomUUID();
    const result = await createBooking({
      bookingId: id, clientName: 'Refused Client', clientPhone: '+2348012345678', ...bad,
    });
    expect(result).not.toHaveProperty('id');
    const { count } = await db.from('bookings')
      .select('id', { count: 'exact', head: true }).eq('id', id);
    expect(count).toBe(0);
  }

  /* Taken with both counts stated. */
  const bookingId = randomUUID();
  expect(await createBooking({
    bookingId, clientName: 'Counts Client', clientPhone: '+2348012345678',
    occasions: [{ occasion: 'Wedding', occasionOn: null }],
    outfits: 3, picturesTotal: 120,
  })).toEqual({ id: bookingId });

  const detail = await readBooking(bookingId);
  expect(detail?.outfits).toBe(3);
  expect(detail?.picturesTotal).toBe(120);
  expect(sayCounts(detail!.outfits, detail!.picturesTotal)).toBe('3 outfits · 120 pictures');

  const held = (await bookingsHeld()).find((b) => b.id === bookingId);
  expect(held).toMatchObject({ outfits: 3, picturesTotal: 120 });
  expect(matchesSearch(held!, '120')).toBe(true);

  /* Counts can be corrected, and cleared again. */
  await amendBooking({ bookingId, outfits: 5 });
  expect((await readBooking(bookingId))?.outfits).toBe(5);
  expect((await readBooking(bookingId))?.picturesTotal).toBe(120);
  await amendBooking({ bookingId, outfits: null, picturesTotal: null });
  const cleared = await readBooking(bookingId);
  expect(cleared?.outfits).toBeNull();
  expect(cleared?.picturesTotal).toBeNull();
  await expect(amendBooking({ bookingId, outfits: -1 })).rejects.toThrow('valid number of outfits');

  /* Another studio cannot read this booking or its counts. */
  const { data: other } = await db.from('studios').insert({ name: 'Booking counts other test' })
    .select('id').single().throwOnError();
  studioIds.push(other.id);
  const { data: otherActor } = await db.from('people').insert({
    studio_id: other.id, name: 'Other Owner', email: 'other@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: other.id, userId: 'test', personId: otherActor.id,
    studioName: 'Booking counts other test', systemRole: 'owner',
  });
  expect(await readBooking(bookingId)).toBeNull();
  expect((await bookingsHeld()).map((b) => b.id)).not.toContain(bookingId);
});
