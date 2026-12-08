import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Requests } from '../Requests';
import { requestsAnswered, requestsWaiting } from '@/weave/bookings/requests';
import { studioBookingForm } from '@/weave/bookings/forms';
import { bookingPackageChoices } from '@/weave/bookings/packageQueries';
import { whoIsAsking } from '@/weave/studio';

export const dynamic = 'force-dynamic';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default async function BookingRequestsPage({ searchParams }: {
  searchParams: Promise<{ form?: string | string[] }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  const { form: filter } = await searchParams;
  const form = typeof filter === 'string' ? await studioBookingForm(filter) : null;
  if (filter && !form) redirect('/bookings/requests');
  const [waiting, answered, request] = await Promise.all([requestsWaiting(form?.id), requestsAnswered(25, form?.id), headers()]);
  const catalogue = waiting?.length ? await bookingPackageChoices(who.studioId) : [];
  const host = request.get('x-forwarded-host') ?? request.get('host') ?? 'localhost:3000';
  const protocol = request.get('x-forwarded-proto') ?? (/(^|\.)localhost(?::\d+)?$/.test(host) ? 'http' : 'https');

  return (
    <div className="q-page q-page-narrow q-booking-requests">
      <header className="q-page-header q-bookings-heading">
        <div>
          <h1 className="q-page-title">{form ? form.title : 'Booking requests'}</h1>
          {form && <p className="q-page-subtitle">Form submissions</p>}
        </div>
        {form && <Link href="/bookings/requests" className="q-btn q-btn-secondary q-btn-sm">All requests</Link>}
      </header>
      {waiting === null ? <p className="q-auth-problem" role="alert">Pending requests unavailable.</p>
        : waiting.length ? <Requests waiting={waiting} catalogue={catalogue} origin={`${protocol}://${host}`} today={new Date().toLocaleDateString('en-CA')} />
          : <section className="q-card q-booking-request-empty" id="requests">
            <h2 className="q-reading">No pending requests</h2>
          </section>}
      <section className="q-stack q-stack-sm" aria-labelledby="answered-requests">
        <h2 className="q-reading" id="answered-requests">Request history</h2>
        {answered === null ? <p className="q-auth-problem" role="alert">Request history unavailable.</p>
          : answered.length ? <ul className="q-bookforms-list">
            {answered.map((entry) => (
              <li key={entry.id}>
                <Link href={`/bookings/${entry.id}`} className="q-booking-history-row q-plain-link">
                  <span className="q-bookform-list-name">
                    <strong>{entry.askedBy ?? 'Unnamed client'}</strong>
                    {entry.askedByEmail && <span className="q-meta-sm">{entry.askedByEmail}</span>}
                    <span className="q-meta-sm">{entry.formSubmission?.title ?? entry.wants ?? 'Booking request'}</span>
                  </span>
                  <span className="q-booking-history-state">
                    {entry.answer === 'taken' ? 'Accepted' : 'Declined'}
                    <time className="q-meta-sm" dateTime={entry.answeredAt}>{day.format(new Date(entry.answeredAt))}</time>
                  </span>
                </Link>
              </li>
            ))}
          </ul> : <p className="q-note">No answered requests</p>}
      </section>
    </div>
  );
}
