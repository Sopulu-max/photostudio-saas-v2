import Link from 'next/link';
import { Plus } from 'lucide-react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { bookingsHeld } from '@/weave/bookings/actions';
import { requestsWaiting } from '@/weave/bookings/requests';
import { BookingList } from './BookingList';
import { Requests } from './Requests';

export const dynamic = 'force-dynamic';

export default async function BookingsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [held, waiting, head] = await Promise.all([bookingsHeld({ includeAvatars: true }), requestsWaiting(), headers()]);
  const host = head.get('x-forwarded-host') ?? head.get('host') ?? 'localhost:3000';
  const scheme = head.get('x-forwarded-proto') ?? (/(^|\.)localhost(?::\d+)?$/.test(host) ? 'http' : 'https');
  const origin = `${scheme}://${host}`;

  const today = new Date().toLocaleDateString('en-CA');
  return (
    <div className="q-page q-bookings-index">
      <header className="q-page-header q-bookings-heading">
        <h1 className="q-page-title">Bookings</h1>
        <div className="q-bookings-heading-actions">
          <Link className="q-btn q-btn-secondary" href="/calendar">Calendar</Link>
          <Link className="q-btn q-btn-primary" href="/bookings/new">
            <Plus size={17} aria-hidden="true" /> New booking
          </Link>
        </div>
      </header>

      <Requests waiting={waiting} origin={origin} today={today} />

      <BookingList bookings={held} today={today} />
    </div>
  );
}
