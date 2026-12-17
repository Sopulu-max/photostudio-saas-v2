import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DashboardSectionModel } from '@/weave/dashboard/sections';

/**
 * The one shell every module section wears.
 *
 * Eyebrow, heading, reading, figures, then whatever the section draws, then a
 * door into the module that owns the facts. Same anatomy for Money, Bookings,
 * Clients, Galleries, Team and Activity, so the page reads as sections of one
 * studio rather than panels arranged by widget.
 */
export function DashboardSection({ model, span = 12, children }: {
  model: DashboardSectionModel;
  /** Columns of the twelve-column stack this section occupies. */
  span?: 4 | 8 | 12;
  children?: ReactNode;
}) {
  return (
    <section className={`q-card q-dash-section q-dash-span${span}`} aria-labelledby={model.id}>
      <header className="q-dash-section-head">
        <div>
          {model.eyebrow && <p className="q-eyebrow">{model.eyebrow}</p>}
          <h2 id={model.id} className="q-dashboard-heading">{model.heading}</h2>
          <p className="q-dash-section-reading">{model.reading}</p>
        </div>
        {model.href && model.linkLabel && (
          <Link className="q-dashboard-section-link" href={model.href}>
            {model.linkLabel} <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        )}
      </header>

      <dl className="q-dash-readings">
        {model.readings.map((reading) => (
          <div
            key={reading.label}
            className="q-dash-reading"
            data-warn={reading.warn || undefined}
          >
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            {reading.detail && <small>{reading.detail}</small>}
          </div>
        ))}
      </dl>

      {children && <div className="q-dash-section-body">{children}</div>}
    </section>
  );
}
