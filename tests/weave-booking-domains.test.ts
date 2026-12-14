import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { bookingsHeld, createBooking, readBooking } from '@/weave/bookings/actions';
import { selectedBookingForm } from '@/weave/bookings/formShape';
import {
  defaultBookingFormId, publicBookingForm, saveBookingForm, staffBookingForms, submitBookingForm,
} from '@/weave/bookings/forms';
import {
  createDomain, createServiceCategory, removeServiceCategory, setBookingClassification,
} from '@/weave/domains/actions';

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

it('a booking says which domains it is for — staff choice, form binding, and the client’s own word', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Booking domains test' })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Booking domains test', systemRole: 'owner',
  });

  /* The business declares its domains in Settings vocabulary first. */
  const { id: photographyId } = await createDomain({ name: 'Photography' });
  const { id: videographyId } = await createDomain({ name: 'Videography' });
  const { id: weddingsId } = await createServiceCategory({ domainId: photographyId, name: 'Weddings' });

  /* The studio's standard form is bound to both domains and one category —
   * freely, in the form builder, like every other part of its design. */
  const standard = selectedBookingForm(await staffBookingForms(), await defaultBookingFormId())!;
  const design = {
    title: standard.title, introduction: standard.introduction,
    askDate: standard.askDate, askDetails: standard.askDetails,
    askPackages: standard.askPackages, fields: standard.fields,
  };
  const published = await saveBookingForm({
    id: standard.id, revisedAt: standard.revisedAt, design, publication: 'publish',
    domainIds: [photographyId, videographyId], serviceCategoryId: weddingsId,
  });
  const bound = selectedBookingForm(await staffBookingForms(), await defaultBookingFormId())!;
  expect(bound.domainIds.sort()).toEqual([photographyId, videographyId].sort());
  expect(bound.serviceCategoryId).toBe(weddingsId);
  expect((await publicBookingForm(published.token))?.domains.map((d) => d.name).sort())
    .toEqual(['Photography', 'Videography']);

  const formRef = { id: standard.id, revisedAt: published.revisedAt, answers: {}, details: '' };

  /* At intake the operator says: this one is Videography only. The stated
   * choice stands over the binding, category and all. */
  const chosenId = randomUUID();
  expect(await createBooking({
    bookingId: chosenId, clientName: 'Film Client', clientPhone: '+2348012345678',
    form: formRef, domainIds: [videographyId], serviceCategoryId: null,
  })).toEqual({ id: chosenId });
  const chosen = await readBooking(chosenId);
  expect(chosen?.domainNames).toEqual(['Videography']);
  expect(chosen?.serviceCategoryId).toBeNull();

  /* Saying nothing takes the form's binding whole, category included. */
  const inheritedId = randomUUID();
  expect(await createBooking({
    bookingId: inheritedId, clientName: 'Both Client', clientPhone: '+2348012345678',
    form: formRef,
  })).toEqual({ id: inheritedId });
  const inherited = await readBooking(inheritedId);
  expect(inherited?.domainNames.sort()).toEqual(['Photography', 'Videography']);
  expect(inherited?.serviceCategoryName).toBe('Weddings');

  /* A domain outside this organisation refuses the booking outright. */
  const refusedId = randomUUID();
  expect(await createBooking({
    bookingId: refusedId, clientName: 'Refused Client', clientPhone: '+2348012345678',
    form: formRef, domainIds: [randomUUID()],
  })).toEqual({ problem: 'Select domains in this organisation.' });
  const { count } = await db.from('bookings').select('id', { count: 'exact', head: true })
    .eq('studio_id', studio.id);
  expect(count).toBe(2);

  /* On the public form the client says it themselves — one of the bound
   * domains, or both. Anything outside the binding is refused. */
  const submission = {
    token: published.token, revisedAt: published.revisedAt,
    name: 'Public Client', email: 'public@example.com', preferredDate: '', details: '', answers: {},
  };
  await expect(submitBookingForm({ ...submission, domainIds: [randomUUID()] }))
    .rejects.toThrow('changed or closed');
  const sent = await submitBookingForm({ ...submission, domainIds: [photographyId] });
  const { data: request } = await db.from('bookings').select('id, service_category_id')
    .eq('studio_id', studio.id).eq('request_token', sent.token).single().throwOnError();
  const { data: requestLinks } = await db.from('booking_domains').select('domain_id')
    .eq('booking_id', request.id).throwOnError();
  expect(((requestLinks ?? []) as { domain_id: string }[]).map((l) => l.domain_id)).toEqual([photographyId]);
  expect(request.service_category_id).toBe(weddingsId);

  /* Classification can be corrected on the booking, like the occasion. */
  await setBookingClassification({ bookingId: chosenId, domainIds: [photographyId], serviceCategoryId: weddingsId });
  const corrected = await readBooking(chosenId);
  expect(corrected?.domainNames).toEqual(['Photography']);
  expect(corrected?.serviceCategoryName).toBe('Weddings');

  /* The register reads the same classification back. */
  const held = await bookingsHeld();
  expect(held.find((b) => b.id === inheritedId)?.domainNames.sort()).toEqual(['Photography', 'Videography']);
  expect(held.find((b) => b.id === inheritedId)?.serviceCategoryName).toBe('Weddings');

  /* Removing the category unclassifies the finer grouping only. */
  await removeServiceCategory({ id: weddingsId });
  const afterRemoval = await readBooking(chosenId);
  expect(afterRemoval?.serviceCategoryId).toBeNull();
  expect(afterRemoval?.domainNames).toEqual(['Photography']);
});
