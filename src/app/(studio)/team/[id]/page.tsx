import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { whoIsAsking } from '@/weave/studio';
import {
  personActivity, readMember, workOf, type TeamActivityItem, type TheirWork,
} from '@/weave/team/actions';
import { attendanceForDate, attendanceHistory, monthlySummaries } from '@/weave/team/attendance';
import { avatarUrls } from '@/weave/people/avatarStorage';
import {
  canRecordAttendance, departmentNamesOf, employmentStatusOf, groupWorkByDay, nextShootOn,
  positionTitlesOf, sayDayStanding, sayDone, sayEmploymentStatus, sayEmploymentType, sayLoad,
  saySystemRole, sayTenure, worksHere,
} from '@/weave/team/shape';
import { EmploymentStatusTag } from '../PeopleRegister';
import { ProfileAttendanceActions } from './ProfileAttendanceActions';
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

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric', minute: '2-digit', hour12: true,
});

const monthName = new Intl.DateTimeFormat('en-GB', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});

function activityLabel(item: TeamActivityItem): string {
  switch (item.action) {
    case 'joined': return 'Employee added';
    case 'left': return 'Employee left';
    case 'rejoined': return 'Employee returned';
    case 'suspended': return 'Employee suspended';
    default: {
      const fields = item.payload ? Object.keys(item.payload) : [];
      const named = fields.filter((f) => f !== 'status');
      return named.length > 0 ? `Details updated · ${named.join(', ')}` : 'Details updated';
    }
  }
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

  const todayStr = new Date().toLocaleDateString('en-CA');
  const monthStart = `${todayStr.slice(0, 7)}-01`;
  const [member, work, activity, monthRows, history, todayRows] = await Promise.all([
    readMember(id),
    workOf(id),
    personActivity(id),
    monthlySummaries(todayStr.slice(0, 7)),
    attendanceHistory({ personId: id, from: monthStart, to: todayStr }),
    attendanceForDate(todayStr),
  ]);
  if (!member) notFound();

  const monthSummary = monthRows.find((r) => r.personId === id)?.summary ?? null;
  const todayRow = todayRows.find((r) => r.personId === id) ?? null;
  const canRecordSelf = canRecordAttendance(who.systemRole as never) || who.personId === id;
  const employmentStatus = employmentStatusOf(member);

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

  /*
   * Employment first, work second. "On N bookings" leads the work card
   * below, where it scopes that list; repeating it here made the strip
   * answer a crew question on what is now an employee profile.
   */
  const readings = [
    {
      label: 'Employment status',
      value: sayEmploymentStatus(employmentStatus),
      detail: sayEmploymentType(member.employmentType),
      warn: employmentStatus !== 'active',
    },
    {
      label: 'Departments',
      value: departmentNamesOf(member) ?? 'Unassigned',
      detail: positionTitlesOf(member) ?? 'No position',
      warn: false,
    },
    {
      label: 'Working days',
      value: member.schedulePattern ?? 'None set',
      detail: member.schedulePattern ? undefined : 'No week recorded',
      warn: !member.schedulePattern,
    },
    { label: 'Next shoot', value: next ? short(next) : 'No date set', detail: next ? undefined : 'Nothing dated ahead', warn: false },
    here
      ? { label: 'Here since', value: short(member.joinedAt), detail: tenure ?? undefined, warn: false }
      : { label: 'Left', value: short(member.leftAt!), detail: 'Former member', warn: true },
  ];

  return (
    <div className="q-page q-profile-page">
      <header className="q-page-header q-profile-header">
        <div>
          <p className="q-eyebrow">
            <Link className="q-profile-back" href="/team/people">People</Link>
          </p>
          <div className="q-row q-row-sm">
            <PersonAvatar name={member.name} url={face} large />
            <span className="q-stack q-stack-xs">
              <h1 className="q-page-title">{member.name}</h1>
              <p className="q-page-subtitle">
                {positionTitlesOf(member) ?? 'No position given'}
                {!here && <span className="q-profile-former">Former member</span>}
                {here && member.suspendedAt && <span className="q-profile-former">Suspended</span>}
                {member.employeeCode && <span className="q-profile-former">{member.employeeCode}</span>}
              </p>
            </span>
          </div>
        </div>

        <Link className="q-btn q-btn-secondary q-btn-sm" href={`/team/${member.id}/edit`}>
          Change details
        </Link>
      </header>

      <nav className="q-profile-tabs" aria-label="Employee sections">
        <a className="q-auth-link" href="#profile-overview">Overview</a>
        <a className="q-auth-link" href="#profile-employment">Employment</a>
        <a className="q-auth-link" href="#profile-attendance">Attendance</a>
        <a className="q-auth-link" href="#profile-activity">Activity</a>
      </nav>

      <dl id="profile-overview" className="q-dash-readings q-profile-readings">
        {readings.map((reading) => (
          <div key={reading.label} className="q-dash-reading" data-warn={reading.warn || undefined}>
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            {reading.detail && <small>{reading.detail}</small>}
          </div>
        ))}
      </dl>

      <div className="q-profile-grid">
        <div className="q-profile-main q-dash-span4">
        <aside className="q-card q-profile-card" aria-labelledby="profile-contact-heading">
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
              <dt>Joined</dt>
              <dd>{on(member.joinedAt)}</dd>
            </div>
            {!here && (
              <div>
                <dt>Left</dt>
                <dd>{on(member.leftAt!)}</dd>
              </div>
            )}
            {member.address && (
              <div>
                <dt>Address</dt>
                <dd>{member.address}</dd>
              </div>
            )}
          </dl>
        </aside>

        <section id="profile-employment" className="q-card q-profile-card" aria-labelledby="profile-employment-heading">
          <header>
            <h2 id="profile-employment-heading" className="q-section-title">Employment</h2>
          </header>
          <dl className="q-profile-contact">
            <div>
              <dt>Employee ID</dt>
              <dd>{member.employeeCode ?? <span className="q-profile-absent">None assigned</span>}</dd>
            </div>
            <div>
              <dt>Departments</dt>
              <dd>{departmentNamesOf(member) ?? <span className="q-profile-absent">Unassigned</span>}</dd>
            </div>
            <div>
              <dt>Positions</dt>
              <dd>{positionTitlesOf(member) ?? <span className="q-profile-absent">No position</span>}</dd>
            </div>
            <div>
              <dt>Reporting manager</dt>
              <dd>
                {member.managerId && member.managerName
                  ? <Link className="q-auth-link" href={`/team/${member.managerId}`}>{member.managerName}</Link>
                  : <span className="q-profile-absent">None assigned</span>}
              </dd>
            </div>
            <div>
              <dt>Employment type</dt>
              <dd>{sayEmploymentType(member.employmentType)}</dd>
            </div>
            <div>
              <dt>Employment status</dt>
              <dd><EmploymentStatusTag member={member} /></dd>
            </div>
            <div>
              <dt>Working days</dt>
              <dd>{member.schedulePattern ?? <span className="q-profile-absent">None set</span>}</dd>
            </div>
            <div>
              <dt>System access</dt>
              <dd>{saySystemRole(member.systemRole)}</dd>
            </div>
          </dl>
        </section>
        </div>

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

          <section id="profile-attendance" className="q-card q-profile-card" aria-labelledby="profile-attendance-heading">
            <header>
              <h2 id="profile-attendance-heading" className="q-reading">Attendance</h2>
              <p className="q-meta">
                {monthName.format(new Date(`${todayStr.slice(0, 7)}-01T00:00:00Z`))}
                {monthSummary && (
                  <>
                    {' · '}
                    {monthSummary.present} present · {monthSummary.late} late · {monthSummary.absent} absent
                    {monthSummary.halfDay > 0 && ` · ${monthSummary.halfDay} half-days`}
                    {monthSummary.onLeave > 0 && ` · ${monthSummary.onLeave} on leave`}
                  </>
                )}
              </p>
            </header>

            {todayRow && (
              <p className="q-meta">
                Today · {sayDayStanding(todayRow.status)}
                {todayRow.checkInAt && ` · in ${clock.format(new Date(todayRow.checkInAt))}`}
                {todayRow.checkOutAt && ` · out ${clock.format(new Date(todayRow.checkOutAt))}`}
              </p>
            )}
            {here && !member.suspendedAt && (
              <ProfileAttendanceActions
                personId={member.id}
                canRecord={canRecordSelf}
                hasCheckIn={Boolean(todayRow?.checkInAt)}
                hasCheckOut={Boolean(todayRow?.checkOutAt)}
              />
            )}

            {history.length === 0 ? (
              <p className="q-dashboard-empty">No attendance recorded this month</p>
            ) : (
              <ul className="q-dash-team-list">
                {history.slice(0, 10).map((row) => (
                  <li key={row.id} className="q-dash-team-row">
                    <span className="q-dash-team-meta">
                      <strong>{short(row.date)}</strong>
                      <span>
                        {row.checkInAt ? `In ${clock.format(new Date(row.checkInAt))}` : 'No check-in'}
                        {row.checkOutAt ? ` · out ${clock.format(new Date(row.checkOutAt))}` : ''}
                      </span>
                    </span>
                    <span
                      className={
                        row.status === 'late' || row.status === 'absent'
                          ? 'q-dash-status q-dash-status-warn'
                          : 'q-dash-status'
                      }
                      data-status={row.status}
                    >
                      {sayDayStanding(row.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link className="q-auth-link" href="/team/attendance">Open attendance register</Link>
          </section>

          <section id="profile-activity" className="q-card q-profile-card" aria-labelledby="profile-activity-heading">
            <header>
              <h2 id="profile-activity-heading" className="q-reading">Activity</h2>
            </header>
            {activity.length === 0 ? (
              <p className="q-dashboard-empty">No activity recorded</p>
            ) : (
              <ul className="q-dash-team-list">
                {activity.map((item) => (
                  <li key={item.id} className="q-dash-team-row">
                    <span className="q-dash-team-meta">
                      <strong>{activityLabel(item)}</strong>
                      <span>
                        {item.actorName ?? 'System'}
                        {' · '}
                        <time dateTime={item.at}>{dayHeading.format(new Date(item.at))} {clock.format(new Date(item.at))}</time>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
