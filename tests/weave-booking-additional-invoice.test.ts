import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { createBooking } from '@/weave/bookings/actions';
import { issueInvoice, recordPayment, voidInvoice } from '@/weave/payments/actions';
import { invoiceBalance } from '@/weave/payments/shape';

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

const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
};

it('bills additional work on the same booking, beside the original invoice', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Additional billing test' })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Additional billing test', systemRole: 'owner',
  });

  const bookingId = randomUUID();
  expect(await createBooking({
    bookingId, clientName: 'Additional Client', clientPhone: '+2348012345678',
    occasions: [{ occasion: 'Wedding', occasionOn: null }],
  })).toEqual({ id: bookingId });

  /* The original agreement, invoiced as always. */
  expect(await issueInvoice(bookingId, formOf({ currency: 'NGN', total: '1000.00' }))).toEqual({ ok: true });

  /* What came after the shoot — more pictures than agreed — bills on the
   * same booking: no description, no invoice. */
  expect(await issueInvoice(bookingId, formOf({ currency: 'NGN', total: '250.00' })))
    .toEqual({ ok: false, problem: 'Give the additional work a description.' });

  /* A different currency refuses; the booking bills in its own currency. */
  expect(await issueInvoice(bookingId, formOf({
    currency: 'USD', total: '250.00', description: 'Extra photos delivered after the shoot',
  }))).toEqual({ ok: false, problem: "Additional billing uses the currency of the booking's invoices." });

  expect(await issueInvoice(bookingId, formOf({
    currency: 'NGN', total: '250.00', description: 'Extra photos delivered after the shoot',
  }))).toEqual({ ok: true });

  const { data: invoices } = await db.from('booking_invoices')
    .select('id, number, description, currency, total_minor, deposit_minor, package_lines, voided_at')
    .eq('studio_id', studio.id).eq('booking_id', bookingId)
    .order('number', { ascending: true }).throwOnError();
  expect(invoices).toHaveLength(2);
  expect(invoices![0]).toMatchObject({ number: 1, currency: 'NGN', total_minor: 100_000, package_lines: [] });
  expect(invoices![1]).toMatchObject({
    number: 2, description: 'Extra photos delivered after the shoot',
    currency: 'NGN', total_minor: 25_000, package_lines: [],
  });

  /* Each invoice takes its own payments, against its own balance. */
  const additional = invoices![1];
  expect(await recordPayment(bookingId, additional.id, randomUUID(), formOf({
    amount: '100.00', receivedOn: new Date().toLocaleDateString('en-CA'), reference: 'Transfer',
  }))).toEqual({ ok: true });
  const balance = invoiceBalance({
    totalMinor: 25_000, depositMinor: null, receivedMinor: 10_000, voidedAt: null,
  });
  expect(balance).toMatchObject({ balance: 15_000, status: 'Balance outstanding' });

  /* Voiding the original leaves the additional billing standing. */
  const original = invoices![0];
  expect(await voidInvoice(bookingId, original.id)).toEqual({ ok: true });
  const { data: afterVoid } = await db.from('booking_invoices')
    .select('id, voided_at').eq('studio_id', studio.id).eq('booking_id', bookingId)
    .order('number', { ascending: true }).throwOnError();
  expect(afterVoid![0].voided_at).not.toBeNull();
  expect(afterVoid![1].voided_at).toBeNull();
});
