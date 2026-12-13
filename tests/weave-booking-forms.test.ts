import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { createBooking } from '@/weave/bookings/actions';
import { saveBookingPackages } from '@/weave/bookings/packageActions';
import { acceptRequest, requestAsAsked, requestBooking, requestsWaiting } from '@/weave/bookings/requests';
import { selectedBookingForm } from '@/weave/bookings/formShape';
import { workFor } from '@/weave/clients/actions';
import {
  createBookingForm, defaultBookingFormId, publicBookingForm, saveBookingForm, setDefaultBookingForm,
  staffBookingForms, studioBookingForm, studioBookingForms, submitBookingForm,
} from '@/weave/bookings/forms';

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

it('accepts only the published design and preserves the submitted question through edits', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Booking form integration test' }).select('id').single().throwOnError();
  studioIds.push(studio.id);
  const owner = { studioId: studio.id, userId: randomUUID(), personId: randomUUID(), systemRole: 'owner', studioName: 'Booking form integration test' };
  vi.mocked(whoIsAsking).mockResolvedValue(owner);
  const { id } = await createBookingForm('Portrait requests');
  const draft = (await studioBookingForm(id))!;
  expect(await publicBookingForm(draft.token)).toBeNull();

  const fieldId = randomUUID();
  const design = {
    title: draft.title, introduction: '', askDetails: false, askDate: true, askPackages: false,
    fields: [{ id: fieldId, label: 'Setting', type: 'choice' as const, required: true, options: ['Studio', 'Outdoors'] }],
  };
  const published = await saveBookingForm({ id, revisedAt: draft.revisedAt, design, publication: 'publish' });
  const response = {
    token: published.token, revisedAt: published.revisedAt, name: 'Test client', email: 'intake@example.com',
    preferredDate: '2027-02-03', details: 'Hidden field', answers: { [fieldId]: 'Outdoors' },
  };
  await expect(submitBookingForm({ ...response, answers: {} })).rejects.toThrow('Answer “Setting”');
  const submission = await submitBookingForm(response);

  await saveBookingForm({
    id, revisedAt: published.revisedAt, design: { ...design, fields: [{ ...design.fields[0], label: 'Venue' }] },
  });
  await expect(submitBookingForm(response)).rejects.toThrow('changed or closed');

  const { data: booking } = await db.from('bookings').select('request_form_id, form_submission, asked_for, scheduled_for, wants, accepted_at')
    .eq('studio_id', studio.id).eq('request_token', submission.token).single().throwOnError();
  expect(booking).toEqual({
    request_form_id: id, asked_for: '2027-02-03', scheduled_for: null, wants: null, accepted_at: null,
    form_submission: { title: 'Portrait requests', answers: [{ id: fieldId, label: 'Setting', type: 'choice', value: 'Outdoors' }] },
  });
  expect(await studioBookingForms()).toEqual(expect.arrayContaining([expect.objectContaining({ id, submissions: 1 })]));
  vi.mocked(whoIsAsking).mockResolvedValue({ ...owner, studioId: randomUUID() });
  await expect(studioBookingForm(id)).resolves.toBeNull();
});

it('keeps the staff default studio scoped and snapshots a staff booking without creating a request', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Default booking form integration test' })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: other } = await db.from('studios').insert({ name: 'Other booking form integration test' })
    .select('id').single().throwOnError();
  studioIds.push(other.id);
  const { data: actor } = await db.from('people').insert({ studio_id: studio.id, name: 'Booking operator', joined_at: new Date().toISOString() })
    .select('id').single().throwOnError();
  const owner = { studioId: studio.id, userId: randomUUID(), personId: actor.id, systemRole: 'owner', studioName: 'Default booking form integration test' };
  vi.mocked(whoIsAsking).mockResolvedValue(owner);

  const standard = selectedBookingForm(await staffBookingForms(), await defaultBookingFormId())!;
  expect(standard).toMatchObject({ title: 'Standard booking form', isStandard: true, askDate: false, askDetails: true });
  const editedStandard = await saveBookingForm({
    id: standard.id, revisedAt: standard.revisedAt, design: { ...standard, title: 'Studio intake' },
  });
  expect(selectedBookingForm(await staffBookingForms(), await defaultBookingFormId()))
    .toMatchObject({ id: standard.id, title: 'Studio intake', isStandard: true });
  expect(await publicBookingForm(editedStandard.token)).toBeNull();

  const { id } = await createBookingForm('Portrait intake');
  expect(await setDefaultBookingForm(id)).toEqual({});
  expect(await defaultBookingFormId()).toBe(id);
  const field = { id: randomUUID(), label: 'Setting', type: 'choice' as const, required: true, options: ['Studio', 'Outdoors'] };
  const draft = (await studioBookingForm(id))!;
  const form = await saveBookingForm({ id, revisedAt: draft.revisedAt, design: { ...draft, fields: [field] } });
  expect(form.publishedAt).toBeNull();

  vi.mocked(whoIsAsking).mockResolvedValue({ ...owner, studioId: other.id });
  expect(await setDefaultBookingForm(id)).toEqual({ problem: 'Booking form unavailable.' });
  expect(await defaultBookingFormId()).toBeNull();
  vi.mocked(whoIsAsking).mockResolvedValue(owner);

  const bookingId = randomUUID();
  const booking = {
    bookingId, clientName: 'Portrait client', clientEmail: 'portrait@example.com', clientPhone: '+2348012345678',
    on: '2027-02-05',
    form: {
      id, revisedAt: form.revisedAt, preferredDate: '2027-02-03', details: 'Natural lighting',
      answers: { [field.id]: 'Outdoors' },
    },
  };
  expect(await createBooking({ ...booking, form: { ...booking.form, answers: {} } }))
    .toEqual({ problem: 'Answer “Setting” before submitting.' });
  expect(await createBooking({ ...booking, form: { ...booking.form, preferredDate: '2027-02-30' } }))
    .toEqual({ problem: 'Enter a valid preferred date.' });
  expect(await createBooking(booking)).toEqual({ id: bookingId });
  expect(await createBooking(booking)).toEqual({ id: bookingId });
  expect(await studioBookingForms()).toEqual(expect.arrayContaining([expect.objectContaining({ id, submissions: 0 })]));
  const { data: row } = await db.from('bookings').select('request_form_id, requested_at, accepted_at, asked_for, scheduled_for, wants, form_submission')
    .eq('studio_id', studio.id).eq('id', bookingId).single().throwOnError();
  expect(row).toEqual({
    request_form_id: id, requested_at: null, accepted_at: expect.any(String),
    asked_for: '2027-02-03', scheduled_for: '2027-02-05', wants: 'Natural lighting',
    form_submission: { title: 'Portrait intake', answers: [{ id: field.id, label: 'Setting', type: 'choice', value: 'Outdoors' }] },
  });
  expect(await setDefaultBookingForm(standard.id)).toEqual({});
  expect(await defaultBookingFormId()).toBe(standard.id);
});

it('leaves client selection to request review and collects repeat bookings under an existing client', async () => {
  const slug = `client-review-${randomUUID()}`;
  const { data: studio } = await db.from('studios').insert({ name: 'Client review integration test', slug })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({ studio_id: studio.id, name: 'Booking operator', joined_at: new Date().toISOString() })
    .select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({ studioId: studio.id, userId: randomUUID(), personId: actor.id, systemRole: 'owner', studioName: 'Client review integration test' });

  const email = 'repeat-client@example.com';
  const firstBookingId = randomUUID();
  const standard = (await staffBookingForms()).find((form) => form.isStandard)!;
  expect(await createBooking({
    bookingId: firstBookingId, clientName: 'Returning client', clientEmail: email, clientPhone: '+2348012345678',
    form: { id: standard.id, revisedAt: standard.revisedAt, answers: {} },
  })).toEqual({ id: firstBookingId });
  const { data: firstBooking } = await db.from('bookings').select('client_id')
    .eq('studio_id', studio.id).eq('id', firstBookingId).single().throwOnError();

  const { id } = await createBookingForm('Event requests');
  const draft = (await studioBookingForm(id))!;
  const published = await saveBookingForm({ id, revisedAt: draft.revisedAt, design: draft, publication: 'publish' });
  const { token } = await submitBookingForm({
    token: published.token, revisedAt: published.revisedAt, name: 'Submitted name', email,
    details: 'Outdoor event', preferredDate: '2027-02-03', answers: {},
  });
  const [request] = (await requestsWaiting(id))!;
  expect(request).toMatchObject({ clientId: null, askedBy: 'Submitted name', askedByEmail: email, formId: id });
  const countContacts = async (contactEmail: string) => (await db.from('people').select('id', { count: 'exact', head: true })
    .eq('studio_id', studio.id).eq('email', contactEmail).throwOnError()).count;
  expect(await countContacts(email)).toBe(1);
  await expect(acceptRequest({ bookingId: request.id, clientId: randomUUID() })).rejects.toThrow('selected client is unavailable');
  await acceptRequest({ bookingId: request.id, clientId: firstBooking.client_id });
  await expect(requestAsAsked(token)).resolves.toMatchObject({ answer: 'taken', askedFor: '2027-02-03' });
  expect(await workFor(firstBooking.client_id)).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: firstBookingId, standing: 'agreed' }),
    expect.objectContaining({ id: request.id, standing: 'agreed', on: null }),
  ]));
  expect(await countContacts(email)).toBe(1);

  const newEmail = 'new-client@example.com';
  const storefront = await requestBooking({ slug, name: 'New client', email: newEmail, wants: 'Portrait session' });
  const newRequest = (await requestsWaiting())!.find((entry) => entry.token === storefront.token)!;
  expect(newRequest).toMatchObject({ clientId: null, askedBy: 'New client' });
  expect(await countContacts(newEmail)).toBe(0);
  const decision = { bookingId: newRequest.id, clientId: null };
  await acceptRequest(decision);
  await expect(acceptRequest(decision)).rejects.toThrow('already been answered');
  expect(await countContacts(newEmail)).toBe(1);
});

it('carries requested packages through review, later edits, and invoice issuance', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Booking packages integration test' })
    .select('id').single().throwOnError();
  studioIds.push(studio.id);
  const { data: actor } = await db.from('people').insert({ studio_id: studio.id, name: 'Booking operator', joined_at: new Date().toISOString() })
    .select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({ studioId: studio.id, userId: randomUUID(), personId: actor.id, systemRole: 'owner', studioName: 'Booking packages integration test' });
  const { data: packages } = await db.from('packages').insert([
    { studio_id: studio.id, name: 'Portrait', price: 500_000, currency: 'NGN', published_at: new Date().toISOString() },
    { studio_id: studio.id, name: 'Studio add-on', price: 250_000, currency: 'NGN' },
  ]).select('id, name').throwOnError();
  const portrait = packages.find((pack) => pack.name === 'Portrait')!;
  const addon = packages.find((pack) => pack.name === 'Studio add-on')!;

  const { id } = await createBookingForm('Portrait requests');
  const draft = (await studioBookingForm(id))!;
  const published = await saveBookingForm({
    id, revisedAt: draft.revisedAt, design: { ...draft, askPackages: true }, publication: 'publish',
  });
  const response = {
    token: published.token, revisedAt: published.revisedAt, name: 'Portrait client', email: 'portrait-package@example.com',
    details: '', preferredDate: '', answers: {},
  };
  await expect(submitBookingForm({ ...response, packages: [{ packageId: addon.id, quantity: 1 }] }))
    .rejects.toThrow('A selected package is unavailable.');
  expect(await requestsWaiting(id)).toEqual([]);
  const { token } = await submitBookingForm({ ...response, packages: [{ packageId: portrait.id, quantity: 2 }] });
  const [requested] = (await requestsWaiting(id))!;
  expect(requested.packages).toMatchObject([{ packageId: portrait.id, quantity: 2, unitMinor: 500_000 }]);
  await db.from('packages').update({ price: 700_000 }).eq('studio_id', studio.id).eq('id', portrait.id).throwOnError();

  const edit = {
    revision: requested.packageRevision, removeDetached: [],
    packages: [{ packageId: portrait.id, quantity: 2 }, { packageId: addon.id, quantity: 1 }],
  };
  await expect(acceptRequest({ bookingId: requested.id, clientId: randomUUID(), packageEdit: edit })).rejects.toThrow('client is unavailable');
  expect((await requestsWaiting(id))![0].packages).toHaveLength(1);
  await acceptRequest({ bookingId: requested.id, clientId: null, packageEdit: edit });
  const revision = async () => (await db.from('bookings').select('updated_at').eq('studio_id', studio.id)
    .eq('id', requested.id).single().throwOnError()).data.updated_at;
  await expect(saveBookingPackages(requested.id, edit)).rejects.toThrow('The booking changed');
  await saveBookingPackages(requested.id, {
    revision: await revision(), removeDetached: [], packages: [{ packageId: portrait.id, quantity: 3 }],
  });
  const { data: lines } = await db.from('booking_packages').select('package_id, quantity, unit_price_minor')
    .eq('studio_id', studio.id).eq('booking_id', requested.id).throwOnError();
  expect(lines).toEqual([{ package_id: portrait.id, quantity: 3, unit_price_minor: 500_000 }]);
  expect((await requestAsAsked(token))?.formSubmission?.requestedPackages)
    .toEqual([{ name: 'Portrait', quantity: 2, unitMinor: 500_000, currency: 'NGN' }]);

  await db.rpc('issue_booking_invoice', {
    p_studio_id: studio.id, p_actor_id: actor.id, p_booking_id: requested.id,
    p_currency: 'NGN', p_total_minor: 1_500_000, p_description: null, p_deposit_minor: null, p_instructions: null,
  }).throwOnError();
  await expect(saveBookingPackages(requested.id, { revision: await revision(), packages: [], removeDetached: [] }))
    .rejects.toThrow('An active invoice covers this booking.');
  const { data: bill } = await db.from('booking_invoices').select('total_minor, package_lines')
    .eq('studio_id', studio.id).eq('booking_id', requested.id).single().throwOnError();
  expect(bill).toEqual({ total_minor: 1_500_000, package_lines: [{ name: 'Portrait', quantity: 3, unitMinor: 500_000 }] });
});
