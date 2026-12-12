'use client';

import { useState } from 'react';
import type { RevenueBucket, StageBreakdownItem } from '@/weave/dashboard/overview';
import { money } from '@/weave/store/shape';

export function RevenueTrendChart({
  buckets, currency, periodLabel, invoicesTotal, storeTotal, combinedTotal, deltaPct,
}: {
  buckets: RevenueBucket[];
  currency: string;
  periodLabel: string;
  invoicesTotal: string;
  storeTotal: string;
  combinedTotal: string;
  deltaPct: number | null;
}) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const active = selectedIndex !== null ? buckets[selectedIndex] ?? null : null;

  const maxTotal = Math.max(0, ...buckets.map((b) => b.total));
  const nonZero = buckets.filter((b) => b.total > 0);
  const avg = nonZero.length > 0 ? Math.round(buckets.reduce((s, b) => s + b.total, 0) / buckets.length) : 0;

  const chartW = 560;
  const chartH = 196;
  const padTop = 18;
  const padBottom = 28;
  const plotH = chartH - padTop - padBottom;
  const count = Math.max(1, buckets.length);
  const stepW = chartW / count;
  const barW = Math.min(34, Math.max(12, stepW * 0.54));
  const avgY = maxTotal > 0 ? padTop + plotH - (avg / maxTotal) * plotH : chartH - padBottom;

  return (
    <section className="q-card q-dash-card q-dash-revenue" aria-labelledby="dash-revenue-heading">
      <header className="q-dash-card-head">
        <div>
          <p className="q-eyebrow">Revenue</p>
          <h2 id="dash-revenue-heading" className="q-dashboard-heading">
            {active ? `${active.label} · ${money(active.total, currency)}` : combinedTotal}
          </h2>
          <p className="q-dashboard-caption">
            {active ? `${periodLabel} bucket` : `${periodLabel} receipts`}
            {deltaPct !== null && !active && (
              <span className={deltaPct >= 0 ? 'q-dash-delta q-dash-delta-up' : 'q-dash-delta q-dash-delta-down'}>
                {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs prior period
              </span>
            )}
          </p>
        </div>

        <dl className="q-dash-split">
          <div>
            <dt><span className="q-dash-swatch q-dash-swatch-invoices" aria-hidden="true" />Invoices</dt>
            <dd>{active ? money(active.invoices, currency) : invoicesTotal}</dd>
          </div>
          <div>
            <dt><span className="q-dash-swatch q-dash-swatch-store" aria-hidden="true" />Print store</dt>
            <dd>{active ? money(active.store, currency) : storeTotal}</dd>
          </div>
          <div>
            <dt>Average</dt>
            <dd>{money(avg, currency)}</dd>
          </div>
        </dl>
      </header>

      {maxTotal === 0 ? (
        <div className="q-dash-chart-empty">
          <p className="q-dashboard-empty">No receipts recorded in this period</p>
        </div>
      ) : (
        <div className="q-dash-svg-wrap" onMouseLeave={() => setSelectedIndex(null)}>
          <svg
            className="q-dash-chart-svg"
            viewBox={`0 0 ${chartW} ${chartH}`}
            role="img"
            aria-label={`Receipts chart for ${periodLabel}`}
          >
            {[0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = Number((padTop + plotH * (1 - ratio)).toFixed(1));
              return <line key={ratio} className="q-dash-grid-line" x1={0} y1={y} x2={chartW} y2={y} />;
            })}

            <line
              className="q-dash-avg-line"
              x1={0}
              y1={Number(avgY.toFixed(1))}
              x2={chartW}
              y2={Number(avgY.toFixed(1))}
            />

            {buckets.map((bucket, index) => {
              const centerX = stepW * index + stepW / 2;
              const x = Number((centerX - barW / 2).toFixed(1));
              const totalH = bucket.total > 0 ? Math.max(3, (bucket.total / maxTotal) * plotH) : 2;
              const storeH = bucket.total > 0 && bucket.store > 0 ? Math.max(2, (bucket.store / maxTotal) * plotH) : 0;
              const invH = Math.max(0, totalH - storeH);
              const invY = Number((padTop + plotH - totalH).toFixed(1));
              const storeY = Number((padTop + plotH - storeH).toFixed(1));
              const isSelected = selectedIndex === index;

              return (
                <g
                  key={bucket.key}
                  className={isSelected ? 'q-dash-bar-group q-dash-bar-group-active' : 'q-dash-bar-group'}
                  tabIndex={0}
                  role="button"
                  aria-label={`${bucket.label}: ${money(bucket.total, currency)}`}
                  onMouseEnter={() => setSelectedIndex(index)}
                  onFocus={() => setSelectedIndex(index)}
                  onBlur={() => setSelectedIndex(null)}
                >
                  <rect
                    className="q-dash-bar-hit"
                    x={Number((stepW * index).toFixed(1))}
                    y={0}
                    width={Number(stepW.toFixed(1))}
                    height={chartH}
                  />
                  {bucket.total === 0 ? (
                    <rect
                      className="q-dash-bar-zero"
                      x={x}
                      y={padTop + plotH - 2}
                      width={Number(barW.toFixed(1))}
                      height={2}
                      rx={1}
                    />
                  ) : (
                    <>
                      {invH > 0 && (
                        <rect
                          className="q-dash-bar-invoices"
                          x={x}
                          y={invY}
                          width={Number(barW.toFixed(1))}
                          height={Number(invH.toFixed(1))}
                          rx={2}
                        />
                      )}
                      {storeH > 0 && (
                        <rect
                          className="q-dash-bar-store"
                          x={x}
                          y={storeY}
                          width={Number(barW.toFixed(1))}
                          height={Number(storeH.toFixed(1))}
                          rx={2}
                        />
                      )}
                    </>
                  )}
                  <text
                    className="q-dash-axis-label"
                    x={Number(centerX.toFixed(1))}
                    y={chartH - 7}
                    textAnchor="middle"
                  >
                    {bucket.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
}

export function BookingsBreakdown({
  byStage, openCount, requestsCount,
}: {
  byStage: StageBreakdownItem[];
  openCount: number;
  requestsCount: number;
}) {
  const stageMax = Math.max(1, ...byStage.map((s) => s.count));

  return (
    <section className="q-card q-dash-card q-dash-pipeline" aria-labelledby="dash-pipeline-heading">
      <header className="q-dash-card-head">
        <div>
          <p className="q-eyebrow">Bookings</p>
          <h2 id="dash-pipeline-heading" className="q-dashboard-heading">Booking statuses</h2>
          <p className="q-dashboard-caption">
            {openCount} open · {requestsCount} {requestsCount === 1 ? 'request' : 'requests'}
          </p>
        </div>
      </header>

      <ul className="q-dash-stage-list">
        {byStage.map((item) => {
          const pct = item.count > 0 ? Math.max(6, Math.round((item.count / stageMax) * 100)) : 0;
          return (
            <li key={item.stage} className="q-dash-stage-row" data-status={item.stage}>
              <span className="q-dash-stage-name">{item.label}</span>
              <svg className="q-dash-hbar" viewBox="0 0 180 10" aria-hidden="true">
                <rect className="q-dash-hbar-track" x={0} y={2} width={180} height={6} rx={3} />
                {pct > 0 && (
                  <rect
                    className="q-dash-hbar-fill"
                    x={0}
                    y={2}
                    width={Number(((pct / 100) * 180).toFixed(1))}
                    height={6}
                    rx={3}
                  />
                )}
              </svg>
              <strong className="q-dash-stage-count">{item.count}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const occasionDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});

export function OccasionBreakdown({
  byOccasion, upcoming, periodLabel,
}: {
  byOccasion: { label: string; count: number; clients: string[] }[];
  upcoming: { label: string; count: number; nextOn: string; clients: string[] }[];
  periodLabel: string;
}) {
  const occasionMax = Math.max(1, ...byOccasion.map((o) => o.count));
  const names = (clients: string[]): string =>
    clients.length > 3
      ? `${clients.slice(0, 3).join(', ')} +${clients.length - 3} more`
      : clients.join(', ');

  return (
    <section className="q-card q-dash-card q-dash-occasions" aria-labelledby="dash-occasions-heading">
      <header className="q-dash-card-head">
        <div>
          <p className="q-eyebrow">Occasions</p>
          <h2 id="dash-occasions-heading" className="q-dashboard-heading">Occasion types</h2>
          <p className="q-dashboard-caption">{periodLabel} shoots by occasion</p>
        </div>
      </header>

      {byOccasion.length === 0 ? (
        <p className="q-dashboard-empty">No shoots with an occasion in this period</p>
      ) : (
        <ul className="q-dash-stage-list q-dash-occasion-list">
          {byOccasion.map((item) => {
            const pct = item.count > 0 ? Math.max(6, Math.round((item.count / occasionMax) * 100)) : 0;
            return (
              <li key={item.label} className="q-dash-stage-row q-dash-occasion-row">
                <span className="q-dash-stage-name">
                  {item.label}
                  {item.clients.length > 0 && (
                    <span className="q-dash-occasion-clients">{names(item.clients)}</span>
                  )}
                </span>
                <svg className="q-dash-hbar" viewBox="0 0 180 10" aria-hidden="true">
                  <rect className="q-dash-hbar-track" x={0} y={2} width={180} height={6} rx={3} />
                  {pct > 0 && (
                    <rect
                      className="q-dash-hbar-fill"
                      x={0}
                      y={2}
                      width={Number(((pct / 100) * 180).toFixed(1))}
                      height={6}
                      rx={3}
                    />
                  )}
                </svg>
                <strong className="q-dash-stage-count">{item.count}</strong>
              </li>
            );
          })}
        </ul>
      )}

      {upcoming.length > 0 && (
        <>
          <h3 className="q-dash-occasion-sub">Coming up · 30 days</h3>
          <ul className="q-dash-occasion-upcoming">
            {upcoming.map((item) => (
              <li key={item.label} className="q-dash-occasion-upcoming-row">
                <span className="q-dash-occasion-upcoming-main">
                  <strong>{item.label}</strong>
                  {item.clients.length > 0 && <span>{names(item.clients)}</span>}
                </span>
                <span>
                  {item.count} ahead · next{' '}
                  <time dateTime={item.nextOn}>
                    {occasionDay.format(new Date(`${item.nextOn}T00:00:00Z`))}
                  </time>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function ActivityBarsChart({ entries }: { entries: { label: string; value: number }[] }) {
  const total = entries.reduce((sum, entry) => sum + entry.value, 0);
  const highest = Math.max(0, ...entries.map((entry) => entry.value));
  const avg = entries.length > 0 ? total / entries.length : 0;

  const width = 420;
  const height = 166;
  const padTop = 22;
  const padBottom = 26;
  const plotH = height - padTop - padBottom;
  const stepW = width / Math.max(1, entries.length);
  const barW = 28;
  const avgY = highest > 0 ? Number((padTop + plotH - (avg / highest) * plotH).toFixed(1)) : height - padBottom;

  return (
    <section className="q-card q-dash-card q-overview-activity-chart" aria-labelledby="activity-chart-heading">
      <header className="q-overview-panel-head">
        <div>
          <p className="q-eyebrow">Studio activity</p>
          <h2 id="activity-chart-heading">Last seven days</h2>
        </div>
        <span>{total} recorded</span>
      </header>

      <div className="q-dash-svg-wrap">
        <svg
          className="q-dash-chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Studio activity recorded over the last seven days"
        >
          {highest > 0 && (
            <line className="q-dash-avg-line" x1={0} y1={avgY} x2={width} y2={avgY} />
          )}
          {entries.map((entry, idx) => {
            const centerX = stepW * idx + stepW / 2;
            const x = Number((centerX - barW / 2).toFixed(1));
            const h = highest > 0 && entry.value > 0 ? Math.max(4, (entry.value / highest) * plotH) : 2;
            const y = Number((padTop + plotH - h).toFixed(1));
            const isPeak = highest > 0 && entry.value === highest;
            return (
              <g key={entry.label}>
                <text
                  className="q-dash-bar-value"
                  x={Number(centerX.toFixed(1))}
                  y={Number(Math.max(12, y - 5).toFixed(1))}
                  textAnchor="middle"
                >
                  {entry.value}
                </text>
                <rect
                  className={
                    entry.value === 0 ? 'q-dash-bar-zero'
                      : isPeak ? 'q-dash-activity-bar q-dash-activity-bar-peak'
                        : 'q-dash-activity-bar'
                  }
                  x={x}
                  y={y}
                  width={barW}
                  height={Number(h.toFixed(1))}
                  rx={3}
                />
                <text
                  className="q-dash-axis-label"
                  x={Number(centerX.toFixed(1))}
                  y={height - 7}
                  textAnchor="middle"
                >
                  {entry.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
