import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { whoIsAsking } from '@/weave/studio';
import { readMember, workOf, type TheirWork } from '@/weave/team/actions';
import { avatarUrls } from '@/weave/people/avatarStorage';
import {
  groupWorkByDay, nextShootOn, sayDone, sayLoad, sayTenure, worksHere,
} from '@/weave/team/shape';
import { sayStage } from '@/weave/bookings/shape';

export const dynamic = 'force-dynamic';

/** A date as the studio reads one. */
function on(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

function short(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

const dayHeading = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
});

function countWord(n: number): string {
  return `${n} ${n === 1 ? 'booking' : 'bookings'}`;
}

function WorkRow({ work }: { work: TheirWork }) {
  const time = work.at?.slice(0, 5);
  return (
    <Link className="q-profile-work-row q-plain-link" href={`/bookings/${work.bookingId}`}>
      <time
        className="q-profile-work-time"
        data-empty={time ? undefined : true}
        dateTime={work.on && time ? `${work.on}T${time}` : work.on ?? undefined}
      >
        {time ?? 'No time set'}
      </time>
      <span className="q-profile-work-main">
        <strong>{work.clientName ?? 'No client'}</strong>
        <span>{work.occasion ?? 'No occasion given'}</span>
      </span>
      <span className="q-cal-status" data-status={work.stage}>{sayStage(work.stage)}</span>
      <ArrowUpRight size={15} aria-hidden="true" />
    </Link>
  );
}

/**
 * One person who works here.
 *
 * IT READS AND DOES NOT CHANGE. Everything that alters them — their details,
 * their picture, their leaving — is on `/team/<id>/edit`.
 *
 * Structured as the rest of the studio now is: who they are, the readings
 * that say what they are carrying, contact in a rail beside the work itself,
 * and the work grouped by day so a date is stated once for a whole day.
 */
export default async function MemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;

  const [member, work] = await Promise.all([readMember(id), workOf(id)]);
  if (!member) notFound();

  const faces = await avatarUrls(who.studioId, [member.avatarPath]);
  const face = member.avatarPath ? faces.get(member.avatarPath) ?? null : null;

  const today = new Date().toLocaleDateString('en-CA');
  const ahead = work.filter((w) => !w.on || w.on >= today);
  const before = work.filter((w) => w.on && w.on < today).reverse();
  const days = groupWorkByDay(ahead.filter((w) => w.on));
  const undated = ahead.filter((w) => !w.on);
  const next = nextShootOn(work, today);
  const here = worksHere(member);
  const tenure = sayTenure(member, today);

  const readings = [
    { label: 'Bookings ahead', value: sayLoad(member), detail: undated.length > 0 ? `${countWord(undated.length)} without a date` : undefined, warn: false },
    { label: 'Next shoot', value: next ? short(next) : 'No date set', detail: next ? undefined : 'Nothing dated ahead', warn: false },
    { label: 'Earlier bookings', value: String(before.length), detail: before.length > 0 ? 'Shots already done' : 'None yet', warn: false },
    here
      ? { label: 'Here since', value: short(member.joinedAt), detail: tenure ?? undefined, warn: false }
      : { label: 'Left', value: short(member.leftAt!), detail: 'Former member', warn: true },
  ];

  return (
    <div className="q-page q-profile-page">
      <header className="q-page-header q-profile-header">
        <div>
          <p className="q-eyebrow">
            <Link className="q-profile-back" href="/team">Team</Link>
          </p>
          <div className="q-row q-row-sm">
            <PersonAvatar name={member.name} url={face} large />
            <span className="q-stack q-stack-xs">
              <h1 className="q-page-title">{member.name}</h1>
              <p className="q-page-subtitle">
                {member.role ?? 'No role given'}
                {!here && <span className="q-profile-former">Former member</span>}
              </p>
            </span>
          </div>
        </div>

        <Link className="q-btn q-btn-secondary q-btn-sm" href={`/team/${member.id}/edit`}>
          Change details
        </Link>
      </header>

      <dl className="q-dash-readings q-profile-readings">
        {readings.map((reading) => (
          <div key={reading.label} className="q-dash-reading" data-warn={reading.warn || undefined}>
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            {reading.detail && <small>{reading.detail}</small>}
          </div>
        ))}
      </dl>

      <div className="q-profile-grid">
        <aside className="q-card q-profile-card q-dash-span4" aria-labelledby="profile-contact-heading">
          <div>
            <h2 id="profile-contact-heading" className="q-section-title">Contact</h2>
          </div>
          <dl className="q-profile-contact">
            <div>
              <dt>Email</dt>
              <dd>
                {member.email
                  ? <a href={`mailto:${member.email}`}>{member.email}</a>
                  : <span className="q-profile-absent">No email address</span>}
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                {member.phone
                  ? <a href={`tel:${member.phone.replace(/\s+/g, '')}`}>{member.phone}</a>
                  : <span className="q-profile-absent">No phone number</span>}
              </dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{member.role ?? <span className="q-profile-absent">No role given</span>}</dd>
            </div>
            <div>
              <dt>Joined</dt>
              <dd>{on(member.joinedAt)}</dd>
            </div>
            {!here && (
              <div>
                <dt>Left</dt>
                <dd>{on(member.leftAt!)}</dd>
              </div>
            )}
          </dl>
        </aside>

        <div className="q-profile-main q-dash-span8">
          <section className="q-card q-profile-card" aria-labelledby="profile-ahead-heading">
            <header>
              <h2 id="profile-ahead-heading" className="q-reading">{sayLoad(member)}</h2>
            </header>

            {ahead.length === 0 ? (
              <p className="q-empty">No bookings ahead</p>
            ) : (
              <div className="q-profile-days">
                {days.map((day) => (
                  <section key={day.on} aria-label={day.on ? dayHeading.format(new Date(`${day.on}T00:00:00Z`)) : undefined}>
                    {day.on && (
                      <h3 className="q-profile-day-heading">
                        {dayHeading.format(new Date(`${day.on}T00:00:00Z`))}
                        {day.on === today && <span className="q-profile-today">Today</span>}
                        <span className="q-profile-day-count">{countWord(day.items.length)}</span>
                      </h3>
                    )}
                    {day.items.map((w) => <WorkRow key={w.bookingId} work={w} />)}
                  </section>
                ))}

                {undated.length > 0 && (
                  <section aria-label="No date set">
                    <h3 className="q-profile-day-heading">
                      No date set
                      <span className="q-profile-day-count">{countWord(undated.length)}</span>
                    </h3>
                    {undated.map((w) => <WorkRow key={w.bookingId} work={w} />)}
                  </section>
                )}
              </div>
            )}
          </section>

          {before.length > 0 && (
            <section className="q-card q-profile-card" aria-labelledby="profile-earlier-heading">
              <header>
                <h2 id="profile-earlier-heading" className="q-reading">{sayDone(before.length)}</h2>
              </header>
              <div>
                {before.slice(0, 10).map((w) => (
                  <Link
                    className="q-profile-work-row q-profile-work-row-earlier q-plain-link"
                    key={w.bookingId}
                    href={`/bookings/${w.bookingId}`}
                  >
                    <time
                      className="q-profile-work-time"
                      dateTime={w.on && w.at ? `${w.on}T${w.at.slice(0, 5)}` : w.on ?? undefined}
                    >
                      {short(w.on!)}
                    </time>
                    <span className="q-profile-work-main">
                      <strong>{w.clientName ?? 'No client'}</strong>
                      <span>{w.occasion ?? 'No occasion given'}</span>
                    </span>
                    <span className="q-cal-status" data-status={w.stage}>{sayStage(w.stage)}</span>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                ))}
              </div>
              {before.length > 10 && (
                <p className="q-meta">{before.length - 10} more earlier {before.length - 10 === 1 ? 'booking' : 'bookings'}</p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
