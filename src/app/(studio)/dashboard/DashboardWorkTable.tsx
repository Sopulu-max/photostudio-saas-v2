'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import type { WorkQueueCategory, WorkQueueItem } from '@/weave/dashboard/shape';

type Filter = 'all' | WorkQueueCategory;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'request', label: 'Requests' },
  { key: 'crew', label: 'Crew' },
  { key: 'schedule', label: 'Dates' },
  { key: 'gallery', label: 'Galleries' },
  { key: 'order', label: 'Orders' },
];

function ProgressRing({ current, target }: { current: number; target: number }) {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const ratio = target > 0 ? Math.min(1, Math.max(0, current / target)) : 0;
  const dash = Number((ratio * circumference).toFixed(2));
  const label = target > 2 ? `${current}/${target}` : `${Math.round(ratio * 100)}%`;

  return (
    <span className="q-dash-ring-cell">
      <svg className="q-dash-ring" viewBox="0 0 24 24" aria-hidden="true">
        <circle className="q-dash-ring-track" cx={12} cy={12} r={radius} />
        {dash > 0 && (
          <circle
            className="q-dash-ring-fill"
            cx={12}
            cy={12}
            r={radius}
            strokeDasharray={`${dash} ${circumference}`}
          />
        )}
      </svg>
      <span>{label}</span>
    </span>
  );
}

export function DashboardWorkTable({ items }: { items: WorkQueueItem[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(8);

  const countOf = (key: Filter) =>
    key === 'all' ? items.length : items.filter((item) => item.category === key).length;

  const visible = filter === 'all' ? items : items.filter((item) => item.category === filter);
  const shown = visible.slice(0, limit);

  return (
    <section className="q-card q-dash-card q-dash-queue" aria-labelledby="dash-queue-heading">
      <header className="q-dash-card-head">
        <div>
          <p className="q-eyebrow">Operations</p>
          <h2 id="dash-queue-heading" className="q-dashboard-heading">Action queue</h2>
          <p className="q-dashboard-caption">
            {items.length === 0 ? 'Nothing awaiting action' : `${items.length} ${items.length === 1 ? 'item' : 'items'} requiring attention`}
          </p>
        </div>

        <nav className="q-dash-filter-tabs" aria-label="Action queue filter">
          {FILTERS.map(({ key, label }) => {
            const count = countOf(key);
            if (key !== 'all' && count === 0) return null;
            return (
              <button
                key={key}
                type="button"
                className={filter === key ? 'q-dash-filter-on' : undefined}
                aria-pressed={filter === key}
                onClick={() => { setFilter(key); setLimit(8); }}
              >
                {label} <span>{count}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {visible.length === 0 ? (
        <p className="q-dashboard-empty">
          {items.length === 0 ? 'Nothing awaiting action' : 'No items in this category'}
        </p>
      ) : (
        <div className="q-dash-table-wrap">
          <table className="q-dash-table">
            <thead>
              <tr>
                <th scope="col">Record</th>
                <th scope="col">Status</th>
                <th scope="col">Progress</th>
                <th scope="col">Waiting</th>
                <th scope="col"><span className="q-sr">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link href={item.href} className="q-dash-table-link q-plain-link">
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </Link>
                  </td>
                  <td>
                    <span className={item.tone === 'warn' ? 'q-dash-status q-dash-status-warn' : 'q-dash-status'}>
                      {item.statusLabel}
                    </span>
                  </td>
                  <td>
                    {item.progress ? (
                      <ProgressRing current={item.progress.current} target={item.progress.target} />
                    ) : (
                      <span className="q-dash-muted">—</span>
                    )}
                  </td>
                  <td className="q-dash-age">{item.age}</td>
                  <td className="q-dash-open">
                    <Link href={item.href} aria-label={`Open ${item.title}`} className="q-dash-row-go">
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {visible.length > limit && (
        <button className="q-dashboard-reset-week" type="button" onClick={() => setLimit(limit + 8)}>
          Show more items
        </button>
      )}
    </section>
  );
}
