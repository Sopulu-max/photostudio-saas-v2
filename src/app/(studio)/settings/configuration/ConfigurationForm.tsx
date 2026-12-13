'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { updateBusinessConfiguration } from '@/weave/settings/actions';
import { DATE_FORMATS, TIME_FORMATS, type Organization } from '@/weave/settings/shape';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR', 'GHS', 'KES', 'ZAR', 'CAD', 'AUD'];

export function ConfigurationForm({ organization, timezones, canManage }: {
  organization: Organization;
  timezones: string[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();

  if (!canManage) {
    const rows: [string, string][] = [
      ['Currency', organization.currency ?? 'Not set — NGN fallback'],
      ['Timezone', organization.timezone ?? 'Server local time'],
      ['Date format', organization.dateFormat ?? 'Default'],
      ['Time format', organization.timeFormat ?? 'Default'],
      ['Default working days', organization.defaultWorkingDays.length > 0
        ? organization.defaultWorkingDays.map((d) => DAY_LABELS[d - 1]).join(', ')
        : 'Not set'],
      ['Default hours', organization.defaultStartTime
        ? `${organization.defaultStartTime} – ${organization.defaultEndTime ?? ''}`
        : 'Not set'],
    ];
    return (
      <section className="q-card q-profile-card" aria-label="Business configuration">
        <dl className="q-profile-contact">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="q-meta">Only an owner or administrator can change configuration.</p>
      </section>
    );
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setSaid(null);
    const form = new FormData(event.currentTarget);
    start(async () => {
      try {
        await updateBusinessConfiguration({
          currency: String(form.get('currency') ?? ''),
          timezone: String(form.get('timezone') ?? ''),
          dateFormat: String(form.get('dateFormat') ?? ''),
          timeFormat: String(form.get('timeFormat') ?? ''),
          defaultWorkingDays: form.getAll('days').map(Number),
          defaultStartTime: String(form.get('defaultStartTime') ?? ''),
          defaultEndTime: String(form.get('defaultEndTime') ?? ''),
        });
        setSaid('Saved');
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-md" onSubmit={onSubmit}>
      <section className="q-card q-stack q-stack-sm" aria-labelledby="config-general-heading">
        <h2 id="config-general-heading" className="q-reading">General</h2>
        <div className="q-people-form-grid">
          <div className="q-field">
            <label className="q-label" htmlFor="cfg-currency">Currency</label>
            <input
              className="q-input" id="cfg-currency" name="currency" list="cfg-currencies"
              defaultValue={organization.currency ?? ''} disabled={working}
              placeholder="NGN"
            />
            <datalist id="cfg-currencies">
              {CURRENCIES.map((c) => <option key={c} value={c} />)}
            </datalist>
            <span className="q-meta-sm">Default for new invoices. Each invoice still carries its own currency.</span>
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="cfg-timezone">Timezone</label>
            <select
              className="q-input" id="cfg-timezone" name="timezone" disabled={working}
              defaultValue={organization.timezone ?? ''}
            >
              <option value="">Server local time</option>
              {timezones.map((tz) => (
                <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>
              ))}
            </select>
            <span className="q-meta-sm">Attendance dates and lateness are read in this zone.</span>
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="cfg-date">Date format</label>
            <select
              className="q-input" id="cfg-date" name="dateFormat" disabled={working}
              defaultValue={organization.dateFormat ?? ''}
            >
              <option value="">Default</option>
              {DATE_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
          </div>
          <div className="q-field">
            <label className="q-label" htmlFor="cfg-time">Time format</label>
            <select
              className="q-input" id="cfg-time" name="timeFormat" disabled={working}
              defaultValue={organization.timeFormat ?? ''}
            >
              <option value="">Default</option>
              {TIME_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="q-card q-stack q-stack-sm" aria-labelledby="config-hours-heading">
        <h2 id="config-hours-heading" className="q-reading">Default working hours</h2>
        <p className="q-meta">Used when creating a new work schedule. Existing schedules keep their own hours.</p>
        <div className="q-people-form-grid">
          <fieldset className="q-field">
            <legend className="q-label">Working days</legend>
            <span className="q-row q-row-sm" role="group" aria-label="Default working days">
              {DAY_LABELS.map((label, i) => (
                <label key={label} className="q-meta">
                  <input
                    type="checkbox" name="days" value={i + 1} disabled={working}
                    defaultChecked={organization.defaultWorkingDays.includes(i + 1)}
                  />{' '}
                  {label}
                </label>
              ))}
            </span>
          </fieldset>
          <div className="q-people-form-grid">
            <div className="q-field">
              <label className="q-label" htmlFor="cfg-start">Start time</label>
              <input
                className="q-input" id="cfg-start" name="defaultStartTime" type="time" disabled={working}
                defaultValue={organization.defaultStartTime ?? ''}
              />
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="cfg-end">End time</label>
              <input
                className="q-input" id="cfg-end" name="defaultEndTime" type="time" disabled={working}
                defaultValue={organization.defaultEndTime ?? ''}
              />
            </div>
          </div>
        </div>
      </section>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      <div className="q-row q-row-between">
        <span className="q-meta">{said ?? (working ? 'Saving' : '')}</span>
        <button className="q-btn q-btn-primary" type="submit" disabled={working}>
          {working ? 'Saving' : 'Save configuration'}
        </button>
      </div>
    </form>
  );
}
