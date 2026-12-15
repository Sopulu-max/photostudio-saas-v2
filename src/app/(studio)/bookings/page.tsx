import Link from 'next/link';
import { Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { bookingsHeld } from '@/weave/bookings/actions';
import { groupOccasions, occasionWords, sayHeld } from '@/weave/bookings/shape';
import { upcomingOccasions } from '@/weave/bookings/register';
import { BookingList } from './BookingList';

const shortDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

export const dynamic = 'force-dynamic';

export default async function BookingsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const held = await bookingsHeld({ includeAvatars: true });
  const today = new Date().toLocaleDateString('en-CA');
  const ahead = held.filter((booking) => !booking.on || booking.on >= today);

  /*
   * What kinds of work the studio takes, and what is coming. Occasions are
   * the studio's own words, grouped case-insensitively; the strip states
   * the most-booked type, how many types there are, and the next one ahead.
   */
  const occasionTypes = groupOccasions(held);
  const comingUp = upcomingOccasions(held, today);
  const nextDated = held
    .filter((booking) => booking.on && booking.on >= today)
    .sort((a, b) => (a.on ?? '').localeCompare(b.on ?? '') || (a.at ?? '').localeCompare(b.at ?? ''))[0];
  const occasionStrip = held.length > 0 ? [
    occasionTypes[0]
      ? { label: 'Most-booked occasion', value: occasionTypes[0].label, detail: `${occasionTypes[0].count} ${occasionTypes[0].count === 1 ? 'booking' : 'bookings'}` }
      : null,
    { label: 'Occasion types', value: String(occasionTypes.length), detail: 'Distinct occasions recorded' },
    nextDated
      ? {
          label: 'Next occasion',
          value: occasionWords(nextDated.occasions) ?? 'No occasion given',
          detail: `${nextDated.clientName ?? 'No client'} · ${shortDay.format(new Date(`${nextDated.on}T00:00:00Z`))}`,
        }
      : null,
    {
      label: 'Coming up · 30 days',
      value: String(comingUp.length),
      detail: comingUp.length > 0 ? `${comingUp[0].label} first` : 'Nothing dated ahead',
    },
  ].filter((reading): reading is { label: string; value: string; detail: string } => reading !== null) : [];
  return (
    <div className="q-page q-bookings-index">
      <header className="q-page-header q-bookings-heading">
        <div>
          <h1 className="q-page-title">Bookings</h1>
          <p className="q-page-subtitle">{sayHeld(ahead, held.length - ahead.length)}</p>
        </div>
        <div className="q-bookings-heading-actions">
          <Link className="q-btn q-btn-secondary" href="/calendar">Calendar</Link>
          <Link className="q-btn q-btn-primary" href="/bookings/new">
            <Plus size={17} aria-hidden="true" /> New booking
          </Link>
        </div>
      </header>

      {occasionStrip.length > 0 && (
        <dl className="q-dash-readings q-profile-readings" aria-label="Occasions">
          {occasionStrip.map((reading) => (
            <div key={reading.label} className="q-dash-reading">
              <dt>{reading.label}</dt>
              <dd>{reading.value}</dd>
              <small>{reading.detail}</small>
            </div>
          ))}
        </dl>
      )}

      <BookingList bookings={held} today={today} />
    </div>
  );
}
