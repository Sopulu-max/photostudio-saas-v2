'use server';

import { occasionRowsFor } from '@/weave/bookings/actions';
import { occasionWords } from '@/weave/bookings/shape';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';

export type StudioActivity = {
  id: string; area: string; action: string; subject: string; actor: string | null;
  source: string; at: string; href: string; related?: { label: string; href: string };
};

const sources = {
  booking: {
    requested: ['Bookings', 'Booking request received', 'Public booking form'],
    started: ['Bookings', 'Booking created', 'Studio booking form'],
    accepted: ['Bookings', 'Booking accepted', 'Booking request decision'],
    declined: ['Bookings', 'Booking declined', 'Booking request decision'],
    amended: ['Bookings', 'Booking updated', 'Booking editor'],
    packages_changed: ['Bookings', 'Booking packages updated', 'Booking packages'],
    invoice_issued: ['Payments', 'Invoice issued', 'Booking invoice register'],
    invoice_voided: ['Payments', 'Invoice voided', 'Booking invoice register'],
    payment_recorded: ['Payments', 'Payment recorded', 'Booking receipt register'],
    payment_voided: ['Payments', 'Payment voided', 'Booking receipt register'],
  },
  gallery: {
    made: ['Galleries', 'Gallery created', 'Gallery creation'],
    opened_on_acceptance: ['Galleries', 'Gallery created', 'Automatic booking gallery'],
    shared: ['Galleries', 'Gallery published', 'Gallery sharing settings'],
    closed: ['Galleries', 'Gallery unpublished', 'Gallery sharing settings'],
    selection_submitted: ['Galleries', 'Selection submitted', 'Client gallery selection'],
    hub_selection_submitted: ['Galleries', 'Client response submitted', 'Gallery Client Hub'],
    album_commented: ['Galleries', 'Album comment added', 'Gallery album proof'],
  },
  order: {
    placed: ['Orders', 'Order placed', 'Gallery checkout'],
    marked: ['Orders', 'Order updated', 'Studio order register'],
  },
  person: {
    joined: ['Team', 'Team member added', 'Studio team register'],
    left: ['Team', 'Team member removed', 'Studio team register'],
    rejoined: ['Team', 'Team member restored', 'Studio team register'],
  },
} satisfies Record<string, Record<string, readonly [string, string, string]>>;

type Subject = keyof typeof sources;
type EventRow = {
  id: string; subject_type: Subject; subject_id: string; action: string; at: string;
  actor: { name: string } | null; payload: { invoice?: string; form_title?: string } | null;
};
type Named = { id: string; name: string | null };
type BookingRecord = {
  id: string; client: Named | null; accepted_at: string | null; declined_at: string | null;
  requester_name: string | null;
};
type BookingHistory = BookingRecord & { requested_at: string | null };
const limit = 24;

export async function recentStudioActivity(): Promise<StudioActivity[] | null> {
  const who = await whoIsAsking();
  if (!who) return null;
  const studio = who.studioId;
  const filter = Object.entries(sources).map(([subject, actions]) =>
    `and(subject_type.eq.${subject},action.in.(${Object.keys(actions).join(',')}))`).join(',');

  try {
    const [events, packages, clients, followUps, recentBookings, recentGalleries] = await Promise.all([
      db.from('events').select('id, subject_type, subject_id, action, at, payload, actor:people(name)')
        .eq('studio_id', studio).eq('actor.studio_id', studio).or(filter)
        .order('at', { ascending: false }).order('id', { ascending: false }).limit(limit).throwOnError(),
      db.from('packages').select('id, name, published_at').eq('studio_id', studio)
        .not('published_at', 'is', null).order('published_at', { ascending: false }).limit(limit).throwOnError(),
      db.from('people').select('id, name, created_at, bookings!inner(id)')
        .eq('studio_id', studio).eq('bookings.studio_id', studio).is('joined_at', null)
        .order('created_at', { ascending: false }).limit(limit).throwOnError(),
      db.from('automation_sends').select('id, sent_at, person:people(name), gallery:galleries(name)')
        .eq('studio_id', studio).eq('person.studio_id', studio).eq('gallery.studio_id', studio)
        .not('sent_at', 'is', null).order('sent_at', { ascending: false }).limit(limit).throwOnError(),
      db.from('bookings').select('id, accepted_at, declined_at, requested_at, requester_name, client:people(id, name)')
        .eq('studio_id', studio).eq('client.studio_id', studio)
        .order('created_at', { ascending: false }).order('id').limit(limit).throwOnError(),
      db.from('galleries').select('id, name, created_at, shared_at, booking_id, booking:bookings(id)')
        .eq('studio_id', studio).eq('booking.studio_id', studio)
        .order('updated_at', { ascending: false }).order('id').limit(limit).throwOnError(),
    ]);

    const rows = (events.data ?? []) as unknown as EventRow[];
    const idsFor = (type: Subject) => [...new Set(rows.filter((row) => row.subject_type === type).map((row) => row.subject_id))];
    const bookingIds = idsFor('booking');
    const galleryIds = idsFor('gallery');
    const orderIds = idsFor('order');
    const personIds = idsFor('person');
    const invoiceIds = [...new Set(rows.flatMap(({ payload }) => typeof payload?.invoice === 'string' ? [payload.invoice] : []))];

    const [bookings, galleries, orders, people, invoices] = await Promise.all([
      bookingIds.length ? db.from('bookings').select('id, accepted_at, declined_at, requester_name, client:people(id, name)')
        .eq('studio_id', studio).eq('client.studio_id', studio).in('id', bookingIds).throwOnError() : null,
      galleryIds.length ? db.from('galleries').select('id, name, booking_id, booking:bookings(id)')
        .eq('booking.studio_id', studio)
        .eq('studio_id', studio).in('id', galleryIds).throwOnError() : null,
      orderIds.length ? db.from('orders').select('id, person:people(name), gallery:galleries(id, name)')
        .eq('studio_id', studio).eq('person.studio_id', studio).eq('gallery.studio_id', studio)
        .in('id', orderIds).throwOnError() : null,
      personIds.length ? db.from('people').select('id, name')
        .eq('studio_id', studio).in('id', personIds).throwOnError() : null,
      invoiceIds.length ? db.from('booking_invoices').select('id, number, booking_id')
        .eq('studio_id', studio).in('id', invoiceIds).throwOnError() : null,
    ]);
    const bookingRecords = new Map(((bookings?.data ?? []) as unknown as BookingRecord[]).map((booking) => [booking.id, booking]));
    const galleryRecords = new Map(((galleries?.data ?? []) as unknown as {
      id: string; name: string; booking_id: string | null; booking: { id: string } | null;
    }[]).map((gallery) => [gallery.id, gallery]));
    const occasionBookingIds = [...new Set([
      ...bookingIds,
      ...[...galleryRecords.values()].flatMap((gallery) => gallery.booking_id ? [gallery.booking_id] : []),
      ...((recentBookings.data ?? []) as unknown as { id: string }[]).map((booking) => booking.id),
      ...((recentGalleries.data ?? []) as unknown as { booking_id: string | null }[])
        .flatMap((gallery) => gallery.booking_id ? [gallery.booking_id] : []),
    ])];
    const occasionsByBooking = await occasionRowsFor(studio, occasionBookingIds);
    const occasionWordOf = (bookingId: string | null | undefined): string | null =>
      bookingId ? occasionWords(occasionsByBooking.get(bookingId) ?? []) : null;
    const orderRecords = new Map(((orders?.data ?? []) as unknown as {
      id: string; person: Named | null; gallery: Named | null;
    }[]).map((order) => [order.id, order]));
    const peopleNames = new Map((people?.data ?? []).map(({ id, name }) => [id, name as string]));
    const invoiceById = new Map((invoices?.data ?? []).map((invoice) => [invoice.id, invoice]));

    const activity = rows.flatMap((row): StudioActivity[] => {
      const subjectId = row.subject_id;
      const definitions: Record<string, readonly [string, string, string]> = sources[row.subject_type];
      const [area, action, source] = definitions[row.action];
      const invoice = invoiceById.get(row.payload?.invoice);
      const booking = bookingRecords.get(subjectId);
      const requestName = row.action === 'requested' ? booking?.requester_name : null;
      const bookingName = booking && ([requestName ?? booking.client?.name ?? booking.requester_name, occasionWordOf(booking.id)]
        .filter(Boolean).join(' · ') || 'Booking');
      const pending = booking && !booking.accepted_at && !booking.declined_at;
      const gallery = galleryRecords.get(subjectId);
      const order = orderRecords.get(subjectId);
      const linkedInvoice = invoice && invoice.booking_id === subjectId;
      const destinations = {
        booking: linkedInvoice ? {
          subject: `Invoice ${invoice.number}${bookingName ? ` · ${bookingName}` : ''}`,
          href: `/payments/${invoice.number}`, related: { label: 'Booking', href: `/bookings/${subjectId}` },
        } : {
          subject: bookingName, href: pending ? `/bookings/requests#request-${subjectId}` : `/bookings/${subjectId}${area === 'Payments' ? '#booking-payments' : ''}`,
          related: booking?.client && { label: booking.client.name ?? 'Client', href: `/clients/${booking.client.id}` },
        },
        gallery: {
          subject: gallery?.name, href: `/galleries/${subjectId}${action.includes('submitted') || row.action === 'album_commented' ? '?panel=activity' : ''}`,
          related: gallery?.booking && gallery.booking_id ? { label: occasionWordOf(gallery.booking_id) ?? 'Booking', href: `/bookings/${gallery.booking_id}` } : undefined,
        },
        order: {
          subject: order && (order.person?.name ?? 'Gallery order'), href: `/orders#order-${subjectId}`,
          related: order?.gallery && { label: order.gallery.name ?? 'Gallery', href: `/galleries/${order.gallery.id}` },
        },
        person: { subject: peopleNames.get(subjectId), href: `/team/${subjectId}`, related: undefined },
      };
      const { subject, href, related } = destinations[row.subject_type];
      if (!subject) return [];
      const formSource = row.subject_type === 'booking' && row.action === 'requested' && typeof row.payload?.form_title === 'string'
        ? `Booking form · ${row.payload.form_title}` : source;
      return [{ id: row.id, area, action, subject, actor: row.actor?.name ?? requestName ?? null, source: formSource, at: row.at, href, related: related ?? undefined }];
    });

    // Older and imported records can have a real timestamp without a log entry.
    const logged = new Set(rows.map((row) => `${row.subject_type}:${row.subject_id}:${row.action}`));
    for (const booking of (recentBookings.data ?? []) as unknown as BookingHistory[]) {
      const action = booking.declined_at ? 'declined' : booking.accepted_at ? 'accepted' : 'requested';
      const at = booking.declined_at ?? booking.accepted_at ?? booking.requested_at;
      if (!at || logged.has(`booking:${booking.id}:${action}`)
        || (action === 'accepted' && logged.has(`booking:${booking.id}:started`))) continue;
      activity.push({
        id: `booking-${booking.id}`, area: 'Bookings', action: sources.booking[action][1],
        subject: [booking.client?.name ?? booking.requester_name, occasionWordOf(booking.id)].filter(Boolean).join(' · ') || 'Booking',
        actor: null, source: 'Booking record timestamp', at,
        href: action === 'requested' ? `/bookings/requests#request-${booking.id}` : `/bookings/${booking.id}`,
        related: booking.client ? { label: booking.client.name ?? 'Client', href: `/clients/${booking.client.id}` } : undefined,
      });
    }
    for (const gallery of (recentGalleries.data ?? []) as unknown as {
      id: string; name: string; created_at: string; shared_at: string | null;
      booking_id: string | null; booking: { id: string } | null;
    }[]) {
      const action = gallery.shared_at ? 'shared' : 'made';
      if (logged.has(`gallery:${gallery.id}:${action}`)
        || (action === 'made' && logged.has(`gallery:${gallery.id}:opened_on_acceptance`))) continue;
      activity.push({
        id: `gallery-${gallery.id}`, area: 'Galleries', action: sources.gallery[action][1], subject: gallery.name,
        actor: null, source: 'Gallery record timestamp', at: gallery.shared_at ?? gallery.created_at,
        href: `/galleries/${gallery.id}`, related: gallery.booking && gallery.booking_id
          ? { label: occasionWordOf(gallery.booking_id) ?? 'Booking', href: `/bookings/${gallery.booking_id}` } : undefined,
      });
    }

    activity.push(
      ...(packages.data ?? []).map(({ id, name, published_at }) => ({
        id: `package-${id}`, area: 'Packages', action: 'Package published', subject: name ?? 'Untitled package',
        actor: null, source: 'Package publication record', at: published_at, href: `/packages/${id}`,
      })),
      ...(clients.data ?? []).map(({ id, name, created_at }) => ({
        id: `client-${id}`, area: 'Clients', action: 'Client profile created', subject: name,
        actor: null, source: 'Client profile record', at: created_at, href: `/clients/${id}`,
      })),
      ...((followUps.data ?? []) as unknown as { id: string; sent_at: string; person: Named | null; gallery: Named | null }[])
        .map(({ id, sent_at, person, gallery }) => ({
          id: `follow-up-${id}`, area: 'Follow-ups', action: 'Follow-up logged as sent',
          subject: [person?.name, gallery?.name].filter(Boolean).join(' · ') || 'Gallery follow-up',
          actor: null, source: 'Studio follow-up register', at: sent_at, href: '/automations',
        })),
    );
    return activity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
  } catch (error) {
    console.error('Dashboard activity unavailable:', error);
    return null;
  }
}
