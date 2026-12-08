import Link from 'next/link';
import { Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { bookingsHeld } from '@/weave/bookings/actions';
import { BookingList } from './BookingList';

export const dynamic = 'force-dynamic';

export default async function BookingsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const held = await bookingsHeld({ includeAvatars: true });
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

      <BookingList bookings={held} today={today} />
    </div>
  );
}
