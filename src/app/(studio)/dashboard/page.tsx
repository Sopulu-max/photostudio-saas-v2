import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { upcomingDeadlines, upcomingShoots } from '@/weave/dashboard/actions';
import { recentStudioActivity, type StudioActivity } from '@/weave/dashboard/activity';
import { overviewRange, studioOverview } from '@/weave/dashboard/overview';
import {
  activitySection, bookingsSection, catalogueSection, clientsSection, displayMoney,
  followUpsSection, galleriesSection, moneySection, teamSection,
  type DashboardSectionModel,
} from '@/weave/dashboard/sections';
import type { GalleryDeadline } from '@/weave/dashboard/shape';
import { money } from '@/weave/store/shape';
import { whoIsAsking } from '@/weave/studio';
import { team } from '@/weave/team/actions';
import { positionTitlesOf, sayLoad, worksHere } from '@/weave/team/shape';
import { DashboardSection } from './DashboardSection';

export const dynamic = 'force-dynamic';

const dayFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});

function dayOf(iso: string): string {
  return dayFmt.format(new Date(`${iso}T00:00:00Z`));
}

const deadlineKind: Record<GalleryDeadline['kind'], string> = {
  selection: 'Selection due',
  hub: 'Submission due',
  expiry: 'Gallery closes',
};

function ActivityRows({ entries }: { entries: StudioActivity[] }) {
  return (
    <ul className="q-dash-team-list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link href={entry.href} className="q-dash-team-row q-dash-team-row-plain q-plain-link">
            <span className="q-dash-team-meta">
              <strong>{entry.subject}</strong>
              <span>{[entry.action, entry.actor ?? entry.source].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="q-dash-team-load">
              <time dateTime={entry.at}>{timeFmt.format(new Date(entry.at))}</time>
            </span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The studio at a glance: headline figures first, then one card per part of
 * the app in the order work flows through it. Every number is read off rows
 * that already exist; each reading states its own basis (today, this month,
 * next seven days, overdue).
 */
export default async function DashboardPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const today = new Date().toLocaleDateString('en-CA');
  const range = overviewRange('month', today);

  const [overview, activity, shoots, deadlines, staff] = await Promise.all([
    studioOverview(range, today),
    recentStudioActivity(),
    upcomingShoots(today),
    upcomingDeadlines(today, { includeOverdue: true }),
    team(),
  ]);

  const activeStaff = staff
    .filter(worksHere)
    .sort((a, b) => b.booked - a.booked || a.name.localeCompare(b.name));
  const faces = await avatarUrls(who.studioId, activeStaff.map((member) => member.avatarPath));
  const followUpActivity = (activity ?? []).filter((entry) => entry.area === 'Follow-ups').slice(0, 5);

  if (overview === null) {
    return (
      <div className="q-page q-page-wide q-dashboard q-overview">
        <h1 className="q-page-title">Dashboard</h1>
        <p className="q-note q-note-bad">Dashboard readings unavailable</p>
      </div>
    );
  }

  const { bookings, payments, today: todayFigures } = overview;
  const zero = money(0, overview.primaryCurrency);
  const kpis = [
    { label: 'Shoots today', value: String(todayFigures.shoots), detail: 'Scheduled today', href: '/bookings', warn: false },
    { label: 'Received today', value: displayMoney(todayFigures.receipts, zero), detail: 'Invoices and orders', href: '/payments', warn: false },
    { label: 'Outstanding', value: displayMoney(payments.outstanding, zero), detail: `${payments.open} open ${payments.open === 1 ? 'invoice' : 'invoices'}`, href: '/payments', warn: payments.open > 0 },
    { label: 'Requests', value: String(bookings.requests), detail: 'Awaiting an answer', href: '/bookings/requests', warn: bookings.requests > 0 },
    { label: 'Next seven days', value: String(bookings.nextSeven), detail: `${bookings.unstaffed} without crew`, href: '/bookings', warn: bookings.unstaffed > 0 },
    { label: 'Deadlines today', value: String(todayFigures.deadlines), detail: 'Galleries and follow-ups', href: '/calendar', warn: false },
  ];

  const maxStage = Math.max(1, ...bookings.byStage.map((s) => s.count));
  const maxRevenue = Math.max(1, ...overview.revenueSeries.map((b) => b.total));
  const nextOccasion = bookings.upcomingOccasions[0];
  const occasionsModel: DashboardSectionModel = {
    id: 'dash-occasions-heading',
    eyebrow: 'Bookings',
    heading: 'Occasions',
    reading: nextOccasion
      ? `${nextOccasion.label} next, on ${dayOf(nextOccasion.nextOn)}`
      : 'Nothing dated in the next 30 days',
    readings: [
      { label: 'Occasion types', value: String(bookings.byOccasion.length) },
      { label: 'Coming up · 30 days', value: String(bookings.upcomingOccasions.length), detail: 'Dated occasions ahead' },
    ],
    href: '/bookings',
    linkLabel: 'Bookings',
  };
  const scheduleModel: DashboardSectionModel = {
    id: 'dash-schedule-heading',
    eyebrow: 'Bookings',
    heading: 'Next seven days',
    reading: `${bookings.nextSeven} ${bookings.nextSeven === 1 ? 'shoot' : 'shoots'} · ${bookings.unstaffed} without crew`,
    readings: [],
    href: '/bookings',
    linkLabel: 'Bookings',
  };

  return (
    <div className="q-page q-page-wide q-dashboard q-overview">
      <h1 className="q-page-title">Dashboard</h1>

      <div className="q-dash-kpis">
        {kpis.map((kpi) => (
          <Link
            key={kpi.label} href={kpi.href} className="q-dash-kpi q-plain-link"
            data-warn={kpi.warn || undefined}
          >
            <span className="q-eyebrow">{kpi.label}</span>
            <strong className="q-dash-kpi-value">{kpi.value}</strong>
            <span className="q-dash-kpi-detail">{kpi.detail}</span>
          </Link>
        ))}
      </div>

      <div className="q-dash-stack">
        <DashboardSection model={bookingsSection(overview)} span={8}>
          <ul className="q-dash-stage-list">
            {bookings.byStage.map((stage) => (
              <li key={stage.stage} className="q-dash-stage-row" data-status={stage.stage}>
                <span className="q-dash-stage-name">{stage.label}</span>
                <svg className="q-dash-hbar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                  <rect className="q-dash-hbar-track" width="100" height="10" />
                  <rect className="q-dash-hbar-fill" width={Math.round((stage.count / maxStage) * 100)} height="10" />
                </svg>
                <span className="q-dash-stage-count">{stage.count}</span>
              </li>
            ))}
          </ul>
        </DashboardSection>

        <DashboardSection model={scheduleModel} span={4}>
          {shoots && shoots.length > 0 ? (
            <ul className="q-dash-team-list">
              {shoots.slice(0, 6).map((shoot) => (
                <li key={shoot.id}>
                  <Link href={`/bookings/${shoot.id}`} className="q-dash-team-row q-dash-team-row-plain q-plain-link">
                    <span className="q-dash-team-meta">
                      <strong>{shoot.occasion ?? shoot.clientName ?? 'Booking'}</strong>
                      <span>
                        {[dayOf(shoot.on), shoot.at?.slice(0, 5), shoot.clientName,
                          shoot.needsCrew ? 'No crew assigned' : shoot.crew.join(', ') || null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="q-meta">No shoots in the next seven days</p>}
        </DashboardSection>

        <DashboardSection model={moneySection(overview)} span={8}>
          {overview.revenueSeries.some((b) => b.total > 0) ? (
            <ul className="q-dash-money-list">
              {overview.revenueSeries.map((bucket) => (
                <li key={bucket.key} className="q-dash-money-row">
                  <span className="q-dash-money-label">{bucket.label}</span>
                  <svg className="q-dash-hbar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                    <rect className="q-dash-hbar-track" width="100" height="10" />
                    <rect className="q-dash-hbar-fill" width={Math.round((bucket.total / maxRevenue) * 100)} height="10" />
                  </svg>
                  <span className="q-dash-money-value">{money(bucket.total, overview.primaryCurrency)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="q-meta">No receipts this month</p>}
        </DashboardSection>

        <DashboardSection model={occasionsModel} span={4}>
          {bookings.byOccasion.length > 0 ? (
            <ul className="q-dash-occasion-upcoming">
              {bookings.byOccasion.slice(0, 6).map((occasion) => (
                <li key={occasion.label} className="q-dash-occasion-upcoming-row">
                  <span className="q-dash-occasion-upcoming-main">
                    <strong>{occasion.label}</strong>
                  </span>
                  <span>{occasion.count}</span>
                </li>
              ))}
            </ul>
          ) : <p className="q-meta">No occasions recorded this month</p>}
          {bookings.upcomingOccasions.length > 0 && (
            <>
              <p className="q-dash-occasion-sub">Coming up · 30 days</p>
              <ul className="q-dash-occasion-upcoming">
                {bookings.upcomingOccasions.slice(0, 5).map((occasion) => (
                  <li key={occasion.label} className="q-dash-occasion-upcoming-row">
                    <span className="q-dash-occasion-upcoming-main">
                      <strong>{occasion.label}</strong>
                      <span>Next on {dayOf(occasion.nextOn)}</span>
                    </span>
                    <span>{occasion.count}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </DashboardSection>

        <DashboardSection model={clientsSection(overview)} span={4}>
          {overview.clients.newest.length > 0 && (
            <ul className="q-dash-team-list">
              {overview.clients.newest.slice(0, 4).map((client) => (
                <li key={client.id}>
                  <Link href={`/clients/${client.id}`} className="q-dash-team-row q-dash-team-row-plain q-plain-link">
                    <span className="q-dash-team-meta">
                      <strong>{client.name ?? 'Unnamed client'}</strong>
                      <span>{dayOf(client.createdAt.slice(0, 10))}</span>
                    </span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashboardSection>

        <DashboardSection model={teamSection(overview)} span={4}>
          {activeStaff.length > 0 && (
            <ul className="q-dash-team-list">
              {activeStaff.slice(0, 4).map((member) => (
                <li key={member.id}>
                  <Link href={`/team/${member.id}`} className="q-dash-team-row q-plain-link">
                    <PersonAvatar name={member.name} url={faces.get(member.avatarPath ?? '') ?? null} />
                    <span className="q-dash-team-meta">
                      <strong>{member.name}</strong>
                      <span>{positionTitlesOf(member) ?? 'No position'}</span>
                    </span>
                    <span className="q-dash-team-load">{sayLoad(member)}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashboardSection>

        <DashboardSection model={galleriesSection(overview)} span={4}>
          {deadlines && deadlines.length > 0 ? (
            <ul className="q-dash-team-list">
              {deadlines.slice(0, 4).map((deadline) => (
                <li key={`${deadline.kind}-${deadline.id}`}>
                  <Link href={`/galleries/${deadline.gallery.id}`} className="q-dash-team-row q-dash-team-row-plain q-plain-link">
                    <span className="q-dash-team-meta">
                      <strong>{deadline.title}</strong>
                      <span>
                        {[deadlineKind[deadline.kind], deadline.gallery.name,
                          deadline.on < today ? 'Overdue' : null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="q-dash-team-load">{dayOf(deadline.on)}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="q-meta">Nothing due</p>}
        </DashboardSection>

        <DashboardSection model={catalogueSection(overview)} span={4} />

        <DashboardSection model={followUpsSection(overview)} span={4}>
          {followUpActivity.length > 0 && (
            <>
              <p className="q-dash-occasion-sub">Recently sent</p>
              <ActivityRows entries={followUpActivity} />
            </>
          )}
        </DashboardSection>

        <DashboardSection model={activitySection(overview)} span={12}>
          {activity && activity.length > 0 && <ActivityRows entries={activity.slice(0, 10)} />}
        </DashboardSection>
      </div>
    </div>
  );
}
