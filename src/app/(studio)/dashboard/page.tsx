import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { theDashboard, upcomingDeadlines, upcomingShoots } from '@/weave/dashboard/actions';
import { recentStudioActivity } from '@/weave/dashboard/activity';
import { overviewRange, studioOverview, type OverviewPeriod } from '@/weave/dashboard/overview';
import {
  activitySection, bookingsSection, clientsSection, displayMoney, galleriesSection,
  moneySection, teamSection,
} from '@/weave/dashboard/sections';
import { buildWorkQueue, sayToday } from '@/weave/dashboard/shape';
import { money } from '@/weave/store/shape';
import { whoIsAsking } from '@/weave/studio';
import { team } from '@/weave/team/actions';
import { positionTitlesOf, sayLoad, worksHere } from '@/weave/team/shape';
import { ActivityBarsChart, BookingsBreakdown, OccasionBreakdown, RevenueTrendChart } from './DashboardCharts';
import { DashboardSection } from './DashboardSection';
import { DashboardWorkTable } from './DashboardWorkTable';
import { StudioActivityTimeline, StudioAgenda } from './DashboardTimelines';
import { TodayBand } from './TodayBand';

export const dynamic = 'force-dynamic';

const periods: { key: OverviewPeriod; label: string }[] = [
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'Month' },
  { key: 'quarter', label: 'Quarter' },
  { key: 'year', label: 'Year' },
];

const fullDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function periodFrom(value: string | string[] | undefined): OverviewPeriod {
  return typeof value === 'string' && periods.some((period) => period.key === value)
    ? value as OverviewPeriod : 'month';
}

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ period?: string | string[] }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const params = await searchParams;
  const now = new Date();
  const today = now.toLocaleDateString('en-CA');
  const range = overviewRange(periodFrom(params.period), today);

  const [overview, activity, queue, shoots, deadlines, staff] = await Promise.all([
    studioOverview(range, today),
    recentStudioActivity(),
    theDashboard(),
    upcomingShoots(today),
    upcomingDeadlines(today, { includeOverdue: true }),
    team(),
  ]);

  const activeStaff = staff
    .filter(worksHere)
    .sort((a, b) => b.booked - a.booked || a.name.localeCompare(b.name));
  const faces = await avatarUrls(who.studioId, activeStaff.map((member) => member.avatarPath));
  const workItems = queue ? buildWorkQueue(queue, shoots, now) : [];

  const todayReading = overview ? sayToday({
    shoots: overview.today.shoots,
    receipts: overview.today.receipts.length > 0 ? displayMoney(overview.today.receipts) : null,
    clientsAdded: overview.today.clientsAdded,
    ordersPlaced: overview.today.ordersPlaced,
    deadlines: overview.today.deadlines,
    requests: overview.today.requests,
  }) : null;

  return (
    <div className="q-page q-page-wide q-dashboard q-overview">
      <header className="q-page-header q-overview-header">
        <div>
          <p className="q-eyebrow">Studio overview</p>
          <h1 className="q-page-title">Dashboard</h1>
          <p className="q-page-subtitle">
            {todayReading ?? (
              <time dateTime={today}>{fullDate.format(new Date(`${today}T00:00:00Z`))}</time>
            )}
          </p>
        </div>
        <div className="q-overview-actions">
          <nav className="q-overview-period" aria-label="Reporting period">
            {periods.map((period) => (
              <Link
                key={period.key}
                href={`/dashboard?period=${period.key}`}
                className={period.key === range.key ? 'q-overview-period-on' : undefined}
                aria-current={period.key === range.key ? 'page' : undefined}
              >
                {period.label}
              </Link>
            ))}
          </nav>
          <Link className="q-btn q-btn-primary" href="/bookings/new">
            <Plus size={17} aria-hidden="true" /> New booking
          </Link>
        </div>
      </header>

      {overview === null ? <p className="q-note q-note-bad">Dashboard readings unavailable</p> : (
        <div className="q-dash-stack">
          <TodayBand
            today={today}
            figures={overview.today}
            primaryCurrency={overview.primaryCurrency}
            shoots={shoots}
            deadlines={deadlines}
          />

          <section className="q-dash-span12" aria-label="Needs attention">
            <DashboardWorkTable items={workItems} />
          </section>

          <DashboardSection model={moneySection(overview)} span={8}>
            <RevenueTrendChart
              buckets={overview.revenueSeries}
              currency={overview.primaryCurrency}
              periodLabel={range.label}
              invoicesTotal={displayMoney(overview.receiptsBreakdown.invoices, money(0, overview.primaryCurrency))}
              storeTotal={displayMoney(overview.receiptsBreakdown.store, money(0, overview.primaryCurrency))}
              combinedTotal={displayMoney(overview.receiptsBreakdown.combined, money(0, overview.primaryCurrency))}
              deltaPct={overview.receiptsBreakdown.deltaPct}
            />
          </DashboardSection>

          <DashboardSection model={clientsSection(overview)} span={4}>
            {overview.clients.newest.length === 0 ? (
              <p className="q-dashboard-empty">No clients</p>
            ) : (
              <ul className="q-dash-client-list">
                {overview.clients.newest.map((client) => (
                  <li key={client.id}>
                    <Link href={`/clients/${client.id}`} className="q-dash-client-row q-plain-link">
                      <PersonAvatar name={client.name ?? '?'} url={null} />
                      <span className="q-dash-client-meta">
                        <strong>{client.name ?? 'Client'}</strong>
                        <span>
                          Client since{' '}
                          <time dateTime={client.createdAt}>
                            {shortDate.format(new Date(client.createdAt))}
                          </time>
                        </span>
                      </span>
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </DashboardSection>

          <DashboardSection model={bookingsSection(overview)} span={8}>
            <div className="q-dash-bookings-types">
              <BookingsBreakdown
                byStage={overview.bookings.byStage}
                openCount={overview.bookings.open}
                requestsCount={overview.bookings.requests}
              />
              <OccasionBreakdown
                byOccasion={overview.bookings.byOccasion}
                upcoming={overview.bookings.upcomingOccasions}
                periodLabel={range.label}
              />
            </div>
            <StudioAgenda today={today} shoots={shoots} deadlines={deadlines} />
          </DashboardSection>

          <DashboardSection model={teamSection(overview)} span={4}>
            {activeStaff.length === 0 ? (
              <p className="q-dashboard-empty">No team members</p>
            ) : (
              <ul className="q-dash-team-list">
                {activeStaff.slice(0, 6).map((member) => (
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

            {overview.bookings.unstaffed > 0 && (
              <p className="q-dash-team-alert">
                {overview.bookings.unstaffed} upcoming{' '}
                {overview.bookings.unstaffed === 1 ? 'shoot' : 'shoots'} without crew assigned
              </p>
            )}
          </DashboardSection>

          <DashboardSection model={galleriesSection(overview)} span={4} />

          <DashboardSection model={activitySection(overview)} span={8}>
            <div className="q-dash-activity-grid">
              <ActivityBarsChart entries={overview.activity} />
              <StudioActivityTimeline entries={activity} />
            </div>
          </DashboardSection>
        </div>
      )}
    </div>
  );
}
