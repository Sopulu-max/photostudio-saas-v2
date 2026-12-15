import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { theDashboard, upcomingDeadlines, upcomingShoots } from '@/weave/dashboard/actions';
import { overviewRange, studioOverview } from '@/weave/dashboard/overview';
import { staffingGaps } from '@/weave/dashboard/shape';
import { recentStudioActivity } from '@/weave/dashboard/activity';
import { bookingPaymentOverview } from '@/weave/payments/queries';

vi.hoisted(async () => {
  if (!globalThis.WebSocket) {
    const { default: WebSocket } = await import('ws');
    vi.stubGlobal('WebSocket', WebSocket);
  }
});
vi.mock('@/weave/studio', () => ({ whoIsAsking: vi.fn() }));
vi.mock('server-only', () => ({}));

const studios: string[] = [];
const today = '2026-12-29';
const stamp = `${today}T10:00:00Z`;

async function studio(name: string) {
  const { data } = await db.from('studios').insert({ name }).select('id').single().throwOnError();
  studios.push(data.id);
  return data.id as string;
}

afterAll(async () => {
  vi.unstubAllGlobals();
  if (studios.length === 0) return;
  const { data } = await db.from('studios').delete().in('id', studios).select('id').throwOnError();
  expect(data).toHaveLength(studios.length);
});

it('reads the schedule, delivery counts and work queue for the signed-in studio', async () => {
  const studioId = await studio('Dashboard readings test');
  const otherStudioId = await studio('Dashboard isolation test');
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId, userId: 'test', personId: 'test', systemRole: 'owner', studioName: 'Dashboard readings test',
  });

  const { data: crew } = await db.from('people').insert({
    studio_id: studioId, name: 'Studio Crew', joined_at: stamp,
  }).select('id').single().throwOnError();
  const specs = [
    { studio_id: studioId, label: 'Last day', scheduled_for: '2027-01-04', at: null, accepted_at: stamp },
    { studio_id: studioId, label: 'Today', scheduled_for: today, at: '10:30', accepted_at: stamp },
    { studio_id: studioId, label: 'Finished today', scheduled_for: today, at: '15:00', accepted_at: stamp, turn: 'done' },
    { studio_id: studioId, label: 'Undated', accepted_at: stamp },
    { studio_id: studioId, label: 'Finished without a date', accepted_at: stamp, turn: 'done' },
    { studio_id: studioId, label: 'Outside the window', scheduled_for: '2027-01-05', accepted_at: stamp },
    { studio_id: studioId, label: 'Pending', scheduled_for: today, requested_at: stamp },
    { studio_id: otherStudioId, label: 'Another studio', scheduled_for: today, accepted_at: stamp },
    { studio_id: otherStudioId, label: 'Another request', requested_at: stamp },
    { studio_id: otherStudioId, label: 'Another undated booking', accepted_at: stamp },
  ];
  const { data: inserted } = await db.from('bookings')
    .insert(specs.map((spec) => { const { label: _label, ...row } = spec; void _label; return row; }), { defaultToNull: false })
    .select('id').throwOnError();
  const bookings = inserted.map((row, i) => ({ id: row.id, occasion: specs[i].label, studio_id: specs[i].studio_id }));
  await db.from('booking_occasions').insert(
    bookings.map((booking) => ({
      studio_id: booking.studio_id, booking_id: booking.id, position: 0, occasion: booking.occasion,
    })),
  ).throwOnError();
  const bookingId = bookings.find(({ occasion }) => occasion === 'Today')!.id;
  const requestId = bookings.find(({ occasion }) => occasion === 'Pending')!.id;

  const [, { data: gallery }, { data: file }, { data: orders }] = await Promise.all([
    db.from('crew').insert({ studio_id: studioId, booking_id: bookingId, person_id: crew.id }).throwOnError(),
    db.from('galleries').insert({
      studio_id: studioId, booking_id: bookingId, name: 'Gallery test', pictures_promised: 3,
    }).select('id').single().throwOnError(),
    db.from('files').insert({
      studio_id: studioId, booking_id: bookingId, name: 'test.jpg', storage_path: `${studioId}/test.jpg`,
    }).select('id').single().throwOnError(),
    db.from('orders').insert([
      { studio_id: studioId, booking_id: bookingId, paid_at: stamp },
      { studio_id: studioId, booking_id: bookingId, paid_at: null },
    ]).select('id, paid_at').throwOnError(),
  ]);
  const { data: section } = await db.from('gallery_sections').insert({
    studio_id: studioId, gallery_id: gallery.id, name: 'Gallery',
  }).select('id').single().throwOnError();
  await db.from('gallery_files').insert({
    studio_id: studioId, gallery_id: gallery.id, section_id: section.id, file_id: file.id,
  }).throwOnError();

  const [shoots, dashboard, activity] = await Promise.all([upcomingShoots(today), theDashboard(), recentStudioActivity()]);
  expect(shoots).toMatchObject([
    { id: bookingId, on: today, at: '10:30:00', crew: ['Studio Crew'], needsCrew: false },
    { occasion: 'Finished today', needsCrew: false },
    { on: '2027-01-04', at: null, crew: [], needsCrew: true },
  ]);
  expect(staffingGaps(shoots ?? []).map((shoot) => shoot.occasion)).toEqual(['Last day']);
  expect(dashboard).toMatchObject({
    unanswered: [{ id: requestId }],
    unscheduled: [{ occasion: 'Undated' }],
    notHandedOver: [{ galleryId: gallery.id, have: 1 }],
    shortOfPromise: [],
    notSent: [{ id: orders.find((order) => order.paid_at !== null)!.id }],
    unpaidOrders: [{ id: orders.find((order) => order.paid_at === null)!.id }],
  });
  expect(activity).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: 'Booking accepted', source: 'Booking record timestamp', href: `/bookings/${bookingId}`, at: expect.stringContaining(today) }),
    expect.objectContaining({ action: 'Gallery created', href: `/galleries/${gallery.id}`, related: { label: 'Today', href: `/bookings/${bookingId}` } }),
  ]));
  expect(activity?.map((entry) => entry.subject)).not.toContain('Another studio');

  await db.from('galleries').update({ shared_at: stamp }).eq('studio_id', studioId)
    .eq('id', gallery.id).throwOnError();
  const afterShare = await theDashboard();
  expect(afterShare?.notHandedOver).toEqual([]);
  expect(afterShare?.shortOfPromise).toMatchObject([{ galleryId: gallery.id, have: 1, promised: 3 }]);
});

it('shows active gallery deadlines in date order for the signed-in studio', async () => {
  const studioId = await studio('Dashboard deadlines test');
  const otherStudioId = await studio('Dashboard deadline isolation test');
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId, userId: 'test', personId: 'test', systemRole: 'owner', studioName: 'Dashboard deadlines test',
  });

  const { data: booking } = await db.from('bookings').insert({ studio_id: studioId })
    .select('id').single().throwOnError();
  const { data: person } = await db.from('people').insert({ studio_id: studioId, name: 'Test client' })
    .select('id').single().throwOnError();
  const { data: galleries } = await db.from('galleries').insert([
    { studio_id: studioId, name: 'Shared gallery', booking_id: booking.id, shared_at: stamp, expires_on: '2027-01-04' },
    { studio_id: studioId, name: 'Unshared gallery', expires_on: today },
    { studio_id: studioId, name: 'Expired gallery', shared_at: stamp, expires_on: '2026-12-28' },
    { studio_id: otherStudioId, name: 'Other gallery', shared_at: stamp, expires_on: today },
  ]).select('id, name').throwOnError();
  const galleryId = galleries.find(({ name }) => name === 'Shared gallery')!.id;

  const selection = { studio_id: studioId, gallery_id: galleryId, person_id: person.id, kind: 'selection', max_items: 3 };
  await db.from('gallery_collections').insert([
    { ...selection, name: 'Client selects', due_on: today },
    { ...selection, name: 'Late selects', due_on: '2026-12-28' },
    { ...selection, name: 'Submitted selects', due_on: today, submitted_at: stamp },
    { ...selection, name: 'Later selects', due_on: '2027-01-05' },
  ]).throwOnError();

  const hub = { studio_id: studioId, gallery_id: galleryId, purpose: 'approval', due_on: '2027-01-02' };
  const { data: requests } = await db.from('gallery_hub_requests').insert([
    { ...hub, title: 'Open approval', status: 'open' },
    { ...hub, title: 'Closed approval', status: 'closed' },
    { ...hub, title: 'Submitted approval', status: 'open' },
    { ...hub, title: 'No collaborators', status: 'open' },
  ]).select('id, title').throwOnError();
  await db.from('gallery_hub_members').insert(
    requests.filter(({ title }) => title !== 'No collaborators').map(({ id, title }) => ({
      studio_id: studioId, request_id: id, person_id: person.id,
      submitted_at: title === 'Submitted approval' ? stamp : null,
    })),
  ).throwOnError();

  const deadlines = await upcomingDeadlines(today);
  expect(deadlines).toMatchObject([
    { kind: 'selection', title: 'Client selects', on: today, gallery: { id: galleryId, bookingId: booking.id } },
    { kind: 'hub', title: 'Open approval', purpose: 'approval', on: '2027-01-02' },
    { kind: 'expiry', title: 'Shared gallery', on: '2027-01-04' },
  ]);
  const includingOverdue = await upcomingDeadlines(today, { includeOverdue: true });
  expect(includingOverdue?.[0]).toMatchObject({ kind: 'selection', title: 'Late selects', on: '2026-12-28' });
  expect(includingOverdue?.some((deadline) => deadline.title === 'Expired gallery')).toBe(false);
});

it('traces recorded payments to their invoice and calculates monthly receipts separately from outstanding balances', async () => {
  const studioId = await studio('Dashboard payments test');
  const { data: person } = await db.from('people').insert({ studio_id: studioId, name: 'Dashboard Operator' })
    .select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId, personId: person.id, userId: 'test', systemRole: 'owner', studioName: 'Dashboard payments test',
  });
  const { data: booking } = await db.from('bookings').insert({
    studio_id: studioId, accepted_at: '2026-11-01T10:00:00Z',
  }).select('id').single().throwOnError();
  const scope = { p_studio_id: studioId, p_booking_id: booking.id, p_actor_id: person.id };
  await db.rpc('issue_booking_invoice', {
    ...scope, p_description: 'Dashboard portrait booking', p_currency: 'NGN',
    p_total_minor: 100_000, p_deposit_minor: null, p_instructions: null,
  }).throwOnError();
  const { data: invoice } = await db.from('booking_invoices').select('id, number').eq('studio_id', studioId)
    .eq('booking_id', booking.id).single().throwOnError();
  const invoiceScope = { ...scope, p_invoice_id: invoice.id };
  const voided = randomUUID();
  for (const [id, date, amount] of [
    [randomUUID(), '2026-10-01', 10_000],
    [randomUUID(), '2026-11-01', 20_000],
    [voided, '2026-11-02', 8_000],
  ] as const) {
    await db.rpc('record_booking_payment', {
      ...invoiceScope, p_payment_id: id, p_amount_minor: amount, p_received_on: date, p_reference: null,
    }).throwOnError();
  }
  await db.rpc('void_booking_payment', { ...invoiceScope, p_payment_id: voided }).throwOnError();

  const [overview, activity] = await Promise.all([bookingPaymentOverview('2026-11-25'), recentStudioActivity()]);
  expect(overview).toMatchObject({ received: [['NGN', 20_000]], outstanding: [['NGN', 70_000]], invoiceCount: 1 });
  expect(activity).toEqual(expect.arrayContaining([
    expect.objectContaining({
      area: 'Payments', action: 'Payment recorded', actor: 'Dashboard Operator', source: 'Booking receipt register',
      href: `/payments/${invoice.number}`, related: { label: 'Booking', href: `/bookings/${booking.id}` },
    }),
  ]));
});

it('derives revenue series, period deltas, and booking stage/turn breakdowns for studioOverview', async () => {
  const studioId = await studio('Dashboard overview analytics test');
  const otherStudioId = await studio('Dashboard overview isolation test');
  const { data: person } = await db.from('people').insert({ studio_id: studioId, name: 'Overview Operator' })
    .select('id').single().throwOnError();
  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId, personId: person.id, userId: 'test', systemRole: 'owner', studioName: 'Dashboard overview analytics test',
  });

  const specs = [
    { studio_id: studioId, label: 'November portrait', accepted_at: '2026-11-05T10:00:00Z', turn: 'scheduled', stage: 'booked', scheduled_for: '2026-11-20' },
    { studio_id: studioId, label: 'November edit', accepted_at: '2026-11-10T10:00:00Z', turn: 'us', stage: 'editing' },
    { studio_id: studioId, label: 'Pending enquiry', requested_at: '2026-11-12T10:00:00Z', turn: 'us', stage: 'enquiry' },
    { studio_id: otherStudioId, label: 'Other studio booking', accepted_at: '2026-11-05T10:00:00Z', turn: 'done', stage: 'delivered' },
  ];
  const { data: inserted } = await db.from('bookings')
    .insert(specs.map((spec) => { const { label: _label, ...row } = spec; void _label; return row; })).select('id').throwOnError();
  const bookings = inserted.map((row, i) => ({ id: row.id, occasion: specs[i].label, studio_id: specs[i].studio_id }));
  await db.from('booking_occasions').insert(
    bookings.map((booking) => ({
      studio_id: booking.studio_id, booking_id: booking.id, position: 0, occasion: booking.occasion,
    })),
  ).throwOnError();
  const mainBookingId = bookings.find((b) => b.occasion === 'November portrait')!.id;

  await db.rpc('issue_booking_invoice', {
    p_studio_id: studioId, p_booking_id: mainBookingId, p_actor_id: person.id,
    p_description: 'November portrait', p_currency: 'NGN',
    p_total_minor: 150_000, p_deposit_minor: null, p_instructions: null,
  }).throwOnError();
  const { data: inv } = await db.from('booking_invoices').select('id')
    .eq('studio_id', studioId).eq('booking_id', mainBookingId).single().throwOnError();
  await db.rpc('record_booking_payment', {
    p_studio_id: studioId, p_booking_id: mainBookingId, p_actor_id: person.id,
    p_invoice_id: inv.id, p_payment_id: randomUUID(), p_amount_minor: 40_000,
    p_received_on: '2026-10-12', p_reference: 'Prior month',
  }).throwOnError();
  await db.rpc('record_booking_payment', {
    p_studio_id: studioId, p_booking_id: mainBookingId, p_actor_id: person.id,
    p_invoice_id: inv.id, p_payment_id: randomUUID(), p_amount_minor: 60_000,
    p_received_on: '2026-11-09', p_reference: 'Current month',
  }).throwOnError();

  const { data: order } = await db.from('orders').insert({
    studio_id: studioId, booking_id: mainBookingId, currency: 'NGN',
    placed_at: '2026-11-10T10:00:00Z', paid_at: '2026-11-11T10:00:00Z',
  }).select('id').single().throwOnError();
  await db.from('order_items').insert({
    studio_id: studioId, order_id: order.id, name: 'Framed print', kind: 'physical',
    unit_price: 20_000, quantity: 1,
  }).throwOnError();

  const month = await studioOverview(overviewRange('month', '2026-11-25'), '2026-11-25');
  expect(month).not.toBeNull();
  expect(month!.primaryCurrency).toBe('NGN');
  expect(month!.receiptsBreakdown.combined).toEqual([{ currency: 'NGN', amount: 80_000 }]);
  expect(month!.receiptsBreakdown.previousCombined).toEqual([{ currency: 'NGN', amount: 40_000 }]);
  expect(month!.receiptsBreakdown.deltaPct).toBe(100);
  expect(month!.revenueSeries.reduce((sum, b) => sum + b.total, 0)).toBe(80_000);
  expect(month!.bookings.byStage.find((s) => s.stage === 'editing')?.count).toBe(1);
  expect(month!.bookings.byStage.find((s) => s.stage === 'enquiry')?.count).toBe(1);
  expect(month!.bookings.byStage.find((s) => s.stage === 'delivered')?.count).toBe(0);
  expect(month!.bookings.byOccasion).toEqual([{ label: 'November portrait', count: 1, clients: [] }]);
  expect(month!.bookings.upcomingOccasions).toEqual([]);

  const year = await studioOverview(overviewRange('year', '2026-11-25'), '2026-11-25');
  expect(year!.revenueSeries).toHaveLength(11);
  expect(year!.receiptsBreakdown.combined).toEqual([{ currency: 'NGN', amount: 120_000 }]);
});
