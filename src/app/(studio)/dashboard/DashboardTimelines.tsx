'use client';

import Link from 'next/link';
import { ArrowUpRight, CalendarDays, CalendarPlus, ChevronDown, Image as ImageIcon, Mail, Package, Radio, ShoppingBag, UserRound, Users, Video, Wallet } from 'lucide-react';
import { useState } from 'react';
import { daysOf } from '@/weave/calendar/shape';
import type { StudioActivity } from '@/weave/dashboard/activity';
import { deadlineLabel, scheduleThrough, type GalleryDeadline, type ScheduledShoot } from '@/weave/dashboard/shape';

const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const fullDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const eventDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const date = (day: string) => new Date(`${day}T00:00:00Z`);
const areaIcons: Record<string, typeof Radio> = {
  Bookings: CalendarPlus, Clients: UserRound, Galleries: ImageIcon, Packages: Package,
  Payments: Wallet, Orders: ShoppingBag, Team: Users, 'Follow-ups': Mail,
};

export function StudioAgenda({ today, shoots, deadlines }: {
  today: string; shoots: ScheduledShoot[] | null; deadlines: GalleryDeadline[] | null;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const through = scheduleThrough(today);
  const week = daysOf(today, through).map((day) => ({
    day, shoots: shoots?.filter((shoot) => shoot.on === day) ?? [],
    deadlines: deadlines?.filter((deadline) => deadline.on === day) ?? [],
  }));
  const visible = week.filter((entry) => selected ? entry.day === selected : entry.shoots.length + entry.deadlines.length > 0);

  return (
    <section className="q-card q-dashboard-panel q-dashboard-agenda" aria-labelledby="studio-agenda">
      <header className="q-dashboard-panel-head">
        <div>
          <h2 className="q-dashboard-heading" id="studio-agenda">Studio schedule</h2>
          <p className="q-dashboard-caption">{shortDay.format(date(today))} – {shortDay.format(date(through))}</p>
        </div>
        <Link className="q-dashboard-section-link" href="/calendar"><CalendarDays size={15} aria-hidden="true" /> Calendar</Link>
      </header>

      <div className="q-dashboard-week" role="group" aria-label="Schedule dates">
        {week.map(({ day, shoots: onDay, deadlines: due }) => {
          const amount = onDay.length + due.length;
          return (
            <button type="button" key={day} className="q-dashboard-week-date" aria-pressed={selected === day}
              aria-label={`${fullDay.format(date(day))}${amount ? `, ${amount} ${amount === 1 ? 'entry' : 'entries'}` : ''}`}
              data-today={day === today || undefined}
              onClick={() => setSelected(selected === day ? null : day)}>
              <span>{day === today ? 'Today' : dayLabel.format(date(day))}</span>
              <strong>{date(day).getUTCDate()}</strong>
              <span className="q-dashboard-date-dot" data-active={amount > 0 || undefined} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="q-dashboard-agenda-body">
        {selected && <button className="q-dashboard-reset-week" type="button" onClick={() => setSelected(null)}>Show full week</button>}
        {shoots === null && <p className="q-note q-note-bad">Shoot schedule unavailable</p>}
        {deadlines === null && <p className="q-note q-note-bad">Gallery deadlines unavailable</p>}
        {shoots !== null && deadlines !== null && !visible.some(({ shoots: onDay, deadlines: due }) => onDay.length || due.length) &&
          <p className="q-dashboard-empty">{selected ? 'No entries on this date' : 'No shoots or gallery deadlines this week'}</p>}
        {visible.filter(({ shoots: onDay, deadlines: due }) => onDay.length || due.length).map(({ day, shoots: onDay, deadlines: due }) => (
          <div className="q-dashboard-day" key={day}>
            <h3 className="q-dashboard-day-title"><time dateTime={day}>{fullDay.format(date(day))}</time></h3>
            {onDay.map((shoot) => (
              <Link href={`/bookings/${shoot.id}`} className="q-dashboard-agenda-entry q-plain-link" key={shoot.id}>
                <span className="q-dashboard-agenda-time">{shoot.at?.slice(0, 5) ?? 'Time unset'}</span>
                <span className="q-dashboard-entry-icon"><Video size={15} aria-hidden="true" /></span>
                <span className="q-dashboard-row-label">
                  <strong>{shoot.occasion ?? shoot.clientName ?? 'Booking'}</strong>
                  <span>{[shoot.occasion && shoot.clientName, shoot.crew.join(', ')].filter(Boolean).join(' · ')}</span>
                  {shoot.needsCrew && <span className="q-warm">No crew assigned</span>}
                </span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            ))}
            {due.map((deadline) => (
              <Link href={`/galleries/${deadline.gallery.id}?panel=${deadline.kind === 'expiry' ? 'sharing' : 'activity'}`}
                className="q-dashboard-agenda-entry q-plain-link" key={`${deadline.kind}:${deadline.id}`}>
                <span className="q-dashboard-agenda-time">Due</span>
                <span className="q-dashboard-entry-icon"><ImageIcon size={15} aria-hidden="true" /></span>
                <span className="q-dashboard-row-label">
                  <strong>{deadline.title}</strong>
                  <span>{deadlineLabel(deadline)}{deadline.kind !== 'expiry' && ` · ${deadline.gallery.name}`}</span>
                </span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export function StudioActivityTimeline({ entries }: { entries: StudioActivity[] | null }) {
  const [area, setArea] = useState('');
  const [limit, setLimit] = useState(4);
  const areas = [...new Set(entries?.map((entry) => entry.area))].sort();
  const filtered = entries?.filter((entry) => !area || entry.area === area) ?? [];

  return (
    <section className="q-card q-dashboard-panel q-dashboard-activity" aria-labelledby="studio-activity">
      <header className="q-dashboard-panel-head">
        <h2 className="q-dashboard-heading" id="studio-activity">Recent activity</h2>
        {areas.length > 1 && (
          <select className="q-dashboard-area-select" aria-label="Activity area" value={area}
            onChange={(event) => { setArea(event.target.value); setLimit(4); }}>
            <option value="">All areas</option>
            {areas.map((name) => <option key={name}>{name}</option>)}
          </select>
        )}
      </header>
      {entries === null ? <p className="q-note q-note-bad">Activity unavailable</p>
        : !filtered.length ? <p className="q-dashboard-empty">No recent activity recorded</p>
          : <div className="q-dashboard-events">
            {filtered.slice(0, limit).map((entry) => {
              const Icon = areaIcons[entry.area] ?? Radio;
              return (
                <details key={entry.id} className="q-dashboard-event">
                  <summary>
                    <span className="q-dashboard-event-marker" data-area={entry.area}><Icon size={15} aria-hidden="true" /></span>
                    <span className="q-dashboard-row-label">
                      <span className="q-dashboard-event-area">
                        <span>{entry.area}</span> · <time dateTime={entry.at}>{shortDay.format(new Date(entry.at))}</time>
                      </span>
                      <strong>{entry.action}</strong>
                      <span>{entry.subject}</span>
                    </span>
                    <ChevronDown className="q-dashboard-event-chevron" size={16} aria-hidden="true" />
                  </summary>
                  <div className="q-dashboard-event-details">
                    <dl>
                      <dt>Recorded by</dt><dd>{entry.actor ?? 'Actor not recorded'}</dd>
                      <dt>Source</dt><dd>{entry.source}</dd>
                      <dt>Recorded at</dt><dd><time dateTime={entry.at}>{eventDate.format(new Date(entry.at))} UTC</time></dd>
                      {entry.related && <><dt>Related record</dt><dd><Link href={entry.related.href}>{entry.related.label}</Link></dd></>}
                    </dl>
                    <Link className="q-dashboard-section-link" href={entry.href}>Open record <ArrowUpRight size={14} aria-hidden="true" /></Link>
                  </div>
                </details>
              );
            })}
          </div>}
      {filtered.length > limit && (
        <button className="q-dashboard-reset-week" type="button" onClick={() => setLimit(limit + 6)}>Show more activity</button>
      )}
    </section>
  );
}
