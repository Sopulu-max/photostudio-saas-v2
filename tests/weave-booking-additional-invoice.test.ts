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
    picturesTotal: 2,
  })).toEqual({ id: bookingId });

  /* The original agreement, invoiced as always. */
  expect(await issueInvoice(bookingId, formOf({ currency: 'NGN', total: '1000.00' }))).toEqual({ ok: true });

  /* Without a submitted selection beyond the agreed total, there is
   * nothing additional to bill — whatever description is supplied. */
  expect(await issueInvoice(bookingId, formOf({
    currency: 'NGN', total: '250.00', description: 'Extra photos delivered after the shoot',
  }))).toEqual({
    ok: false,
    problem: 'Additional billing requires a submitted selection with more pictures than the total agreed for this booking.',
  });

  /* The client submits three pictures where two were agreed. Those three
   * are the structural fact; their excess is one additional picture. */
  const { data: gallery } = await db.from('galleries').insert({
    studio_id: studio.id, booking_id: bookingId, name: 'Additional billing gallery',
  }).select('id').single().throwOnError();
  const { data: files } = await db.from('files').insert([1, 2, 3].map((n) => ({
    studio_id: studio.id,
    booking_id: bookingId,
    storage_path: `${studio.id}/${bookingId}/extra-${n}.jpg`,
    name: `extra-${n}.jpg`,
    mime_type: 'image/jpeg',
    added_by: actor.id,
  }))).select('id').throwOnError();
  const { data: section } = await db.from('gallery_sections').insert({
    studio_id: studio.id, gallery_id: gallery.id, name: 'Gallery',
  }).select('id').single().throwOnError();
  await db.from('gallery_files').insert(
    files.map((file, index) => ({
      studio_id: studio.id, gallery_id: gallery.id, section_id: section.id, file_id: file.id, position: index,
    })),
  ).throwOnError();
  const { data: selection } = await db.from('gallery_collections').insert({
    studio_id: studio.id,
    gallery_id: gallery.id,
    person_id: actor.id,
    name: 'Client selection',
    kind: 'selection',
    max_items: 3,
    submitted_at: new Date().toISOString(),
  }).select('id').single().throwOnError();
  await db.from('gallery_collection_files').insert(
    files.map((file) => ({
      studio_id: studio.id, gallery_id: gallery.id, collection_id: selection.id, file_id: file.id,
    })),
  ).throwOnError();

  /* A different currency refuses; the booking bills in its own currency. */
  expect(await issueInvoice(bookingId, formOf({
    currency: 'USD', total: '250.00',
  }))).toEqual({ ok: false, problem: "Additional billing uses the currency of the booking's invoices." });

  /* No description is asked for: the invoice names the extra picture. */
  expect(await issueInvoice(bookingId, formOf({
    currency: 'NGN', total: '250.00',
  }))).toEqual({ ok: true });

  /* The same excess cannot be billed twice while that invoice stands. */
  expect(await issueInvoice(bookingId, formOf({
    currency: 'NGN', total: '250.00',
  }))).toEqual({
    ok: false,
    problem: 'Additional billing requires a submitted selection with more pictures than the total agreed for this booking.',
  });

  const { data: invoices } = await db.from('booking_invoices')
    .select('id, number, description, currency, total_minor, deposit_minor, package_lines, additional_pictures, voided_at')
    .eq('studio_id', studio.id).eq('booking_id', bookingId)
    .order('number', { ascending: true }).throwOnError();
  expect(invoices).toHaveLength(2);
  expect(invoices![0]).toMatchObject({ number: 1, currency: 'NGN', total_minor: 100_000, package_lines: [] });
  expect(invoices![1]).toMatchObject({
    number: 2, description: '1 additional picture beyond the agreed total',
    currency: 'NGN', total_minor: 25_000, package_lines: [], additional_pictures: 1,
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

  /* A submitted Client Hub selection counts too: a fourth distinct picture
   * becomes billable even though the collection excess is already billed. */
  const { data: hubRequest } = await db.from('gallery_hub_requests').insert({
    studio_id: studio.id,
    gallery_id: gallery.id,
    title: 'Client Hub selection',
    purpose: 'selection',
    max_items: 4,
    created_by: actor.id,
  }).select('id').single().throwOnError();
  const { data: hubMember } = await db.from('gallery_hub_members').insert({
    studio_id: studio.id,
    request_id: hubRequest.id,
    person_id: actor.id,
    submitted_at: new Date().toISOString(),
  }).select('id').single().throwOnError();
  const { data: fourthFile } = await db.from('files').insert({
    studio_id: studio.id,
    booking_id: bookingId,
    storage_path: `${studio.id}/${bookingId}/extra-4.jpg`,
    name: 'extra-4.jpg',
    mime_type: 'image/jpeg',
    added_by: actor.id,
  }).select('id').single().throwOnError();
  await db.from('gallery_files').insert({
    studio_id: studio.id, gallery_id: gallery.id, section_id: section.id, file_id: fourthFile.id, position: 3,
  }).throwOnError();
  await db.from('gallery_hub_selections').insert({
    studio_id: studio.id, request_id: hubRequest.id, member_id: hubMember.id, file_id: fourthFile.id,
  }).throwOnError();

  expect(await issueInvoice(bookingId, formOf({
    currency: 'NGN', total: '250.00',
  }))).toEqual({ ok: true });
  const { data: hubInvoice } = await db.from('booking_invoices')
    .select('description, additional_pictures')
    .eq('studio_id', studio.id).eq('booking_id', bookingId)
    .order('number', { ascending: false }).limit(1).single().throwOnError();
  expect(hubInvoice).toMatchObject({
    description: '1 additional picture beyond the agreed total',
    additional_pictures: 1,
  });

  /* Voiding an additional invoice frees its pictures to be billed again. */
  const { data: hubInvoiceRow } = await db.from('booking_invoices')
    .select('id').eq('studio_id', studio.id).eq('booking_id', bookingId)
    .order('number', { ascending: false }).limit(1).single().throwOnError();
  expect(await voidInvoice(bookingId, hubInvoiceRow.id)).toEqual({ ok: true });
  expect(await issueInvoice(bookingId, formOf({
    currency: 'NGN', total: '250.00',
  }))).toEqual({ ok: true });
});
