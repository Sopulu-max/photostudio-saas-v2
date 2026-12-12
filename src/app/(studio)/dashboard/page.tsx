import Link from 'next/link';
import {
  ArrowUpRight, Plus, Users,
} from 'lucide-react';
import { redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { theDashboard, upcomingDeadlines, upcomingShoots } from '@/weave/dashboard/actions';
import { recentStudioActivity } from '@/weave/dashboard/activity';
import { overviewRange, studioOverview, type CurrencyAmount, type OverviewPeriod } from '@/weave/dashboard/overview';
import { buildWorkQueue } from '@/weave/dashboard/shape';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { money } from '@/weave/store/shape';
import { whoIsAsking } from '@/weave/studio';
import { team } from '@/weave/team/actions';
import { sayLoad, worksHere } from '@/weave/team/shape';
import { ActivityBarsChart, BookingsBreakdown, RevenueTrendChart, Sparkline } from './DashboardCharts';
import { StudioActivityTimeline, StudioAgenda } from './DashboardTimelines';
import { DashboardWorkTable } from './DashboardWorkTable';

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

function displayMoney(amounts: CurrencyAmount[], empty = '—') {
  return amounts.length ? amounts.map(({ amount, currency }) => money(amount, currency)).join(' · ') : empty;
}

function periodFrom(value: string | string[] | undefined): OverviewPeriod {
  return typeof value === 'string' && periods.some((period) => period.key === value)
    ? value as OverviewPeriod : 'month';
}

function Metric({
  label, value, detail, href, sparkline, delta, warn = false,
}: {
  label: string;
  value: string | number;
  detail: string;
  href: string;
  sparkline?: number[];
  delta?: number | null;
  warn?: boolean;
}) {
  return (
    <Link href={href} className="q-overview-metric q-plain-link">
      <div className="q-dash-metric-top">
        <span>{label}</span>
        {delta !== undefined && delta !== null ? (
          <span className={delta >= 0 ? 'q-dash-delta q-dash-delta-up' : 'q-dash-delta q-dash-delta-down'}>
            {delta >= 0 ? `+${delta}%` : `${delta}%`}
          </span>
        ) : (
          <ArrowUpRight size={15} aria-hidden="true" />
        )}
      </div>
      <strong>{value}</strong>
      <small className={warn ? 'q-warm' : undefined}>{detail}</small>
      {sparkline && <Sparkline values={sparkline} label={`${label} trend`} />}
    </Link>
  );
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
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

  return (
    <div className="q-page q-page-wide q-dashboard q-overview">
      <header className="q-page-header q-overview-header">
        <div>
          <p className="q-eyebrow">Studio overview</p>
          <h1 className="q-page-title">Dashboard</h1>
          <p className="q-page-subtitle">
            <time dateTime={today}>{fullDate.format(new Date(`${today}T00:00:00Z`))}</time>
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

      {overview === null ? <p className="q-note q-note-bad">Dashboard readings unavailable</p> : <>
        <section className="q-overview-metrics" aria-label={`${range.label} headline metrics`}>
          <Metric
            label="Receipts"
            value={displayMoney(overview.receiptsBreakdown.combined)}
            detail={range.label}
            href="/payments"
            sparkline={overview.sparklines.receipts}
            delta={overview.receiptsBreakdown.deltaPct}
          />
          <Metric
            label="Open balance"
            value={displayMoney(overview.payments.outstanding)}
            detail={`${overview.payments.open} open ${overview.payments.open === 1 ? 'invoice' : 'invoices'}`}
            href="/payments"
          />
          <Metric
            label="Open bookings"
            value={overview.bookings.open}
            detail={`${overview.bookings.scheduled} scheduled · ${overview.bookings.requests} ${overview.bookings.requests === 1 ? 'request' : 'requests'}`}
            href="/bookings"
            sparkline={overview.sparklines.bookings}
            delta={pctDelta(overview.bookings.createdInRange, overview.bookings.previousCreatedInRange)}
          />
          <Metric
            label="Orders to fulfil"
            value={overview.orders.toFulfil}
            detail={`${overview.orders.placed} placed · ${overview.orders.unpaid} unpaid`}
            href="/orders"
            sparkline={overview.sparklines.orders}
            delta={pctDelta(overview.orders.placed, overview.orders.previousPlaced)}
          />
          <Metric
            label="Upcoming shoots"
            value={overview.bookings.nextSeven}
            detail={overview.bookings.unstaffed > 0
              ? `${overview.bookings.unstaffed} without crew`
              : 'All upcoming shoots staffed'}
            href="/calendar"
            warn={overview.bookings.unstaffed > 0}
          />
        </section>

        <section className="q-dash-analytics" aria-label="Revenue and booking analytics">
          <RevenueTrendChart
            buckets={overview.revenueSeries}
            currency={overview.primaryCurrency}
            periodLabel={range.label}
            invoicesTotal={displayMoney(overview.receiptsBreakdown.invoices, money(0, overview.primaryCurrency))}
            storeTotal={displayMoney(overview.receiptsBreakdown.store, money(0, overview.primaryCurrency))}
            combinedTotal={displayMoney(overview.receiptsBreakdown.combined, money(0, overview.primaryCurrency))}
            deltaPct={overview.receiptsBreakdown.deltaPct}
          />
          <BookingsBreakdown
            byStage={overview.bookings.byStage}
            openCount={overview.bookings.open}
            requestsCount={overview.bookings.requests}
          />
        </section>

        <section className="q-dash-ops" aria-label="Schedule and studio team">
          <StudioAgenda today={today} shoots={shoots} deadlines={deadlines} />

          <section className="q-card q-dash-card q-dash-team" aria-labelledby="dash-team-heading">
            <header className="q-dashboard-panel-head">
              <div>
                <h2 className="q-dashboard-heading" id="dash-team-heading">Team</h2>
                <p className="q-dashboard-caption">
                  {overview.team.active} active · {overview.team.assigned} upcoming {overview.team.assigned === 1 ? 'assignment' : 'assignments'}
                </p>
              </div>
              <Link className="q-dashboard-section-link" href="/team">
                <Users size={15} aria-hidden="true" /> Manage
              </Link>
            </header>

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
                        <span>{member.role ?? 'Role unset'}</span>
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
                {overview.bookings.unstaffed} upcoming {overview.bookings.unstaffed === 1 ? 'shoot' : 'shoots'} without crew assigned
              </p>
            )}
          </section>
        </section>

        <section className="q-dash-work" aria-label="Action queue and activity">
          <DashboardWorkTable items={workItems} />
          <div className="q-dash-work-rail">
            <ActivityBarsChart entries={overview.activity} />
            <StudioActivityTimeline entries={activity} />
          </div>
        </section>
      </>}
    </div>
  );
}
