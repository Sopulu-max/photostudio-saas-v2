'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { Search } from 'lucide-react';
import {
  correctAttendance, recordCheckIn, recordCheckOut, recordManual,
  type AttendanceRow,
} from '@/weave/team/attendance';
import {
  sayDayStanding, type AttendanceStatus,
} from '@/weave/team/shape';

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric', minute: '2-digit', hour12: true,
});

function clockOf(iso: string | null): string {
  return iso ? clock.format(new Date(iso)) : '—';
}

function timeInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'late', 'half-day', 'on-leave', 'absent'];

export function AttendanceRegister({ rows, date, today, canCorrect }: {
  rows: AttendanceRow[];
  date: string;
  today: string;
  canCorrect: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [working, start] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.name, r.employeeCode, r.departmentNames, r.positionTitles]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q));
  }, [rows, query]);

  function run(fn: () => Promise<unknown>) {
    setProblem(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  const isToday = date === today;

  return (
    <div className="q-stack q-stack-sm">
      <div className="q-attendance-search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          aria-label="Search employees"
          placeholder="Search employee"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}

      <div className="q-dash-table-wrap">
        <table className="q-dash-table">
          <thead>
            <tr>
              <th scope="col">Employee</th>
              <th scope="col">Department</th>
              <th scope="col">Scheduled</th>
              <th scope="col">Check-in</th>
              <th scope="col">Check-out</th>
              <th scope="col">Status</th>
              <th scope="col"><span className="q-sr">Record</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.personId}>
                <td>
                  <Link className="q-dash-table-link q-plain-link" href={`/team/${row.personId}`}>
                    <strong>{row.name}</strong>
                    <span>{row.positionTitles ?? row.employeeCode ?? ''}</span>
                  </Link>
                </td>
                <td>{row.departmentNames ?? 'Unassigned'}</td>
                <td>{row.scheduledStart ?? '—'}</td>
                <td>{clockOf(row.checkInAt)}</td>
                <td>{clockOf(row.checkOutAt)}</td>
                <td>
                  <span
                    className={
                      row.status === 'late' || row.status === 'absent' || row.status === 'suspended' || row.status === 'no-schedule'
                        ? 'q-dash-status q-dash-status-warn'
                        : 'q-dash-status'
                    }
                    data-status={row.status}
                  >
                    {sayDayStanding(row.status)}
                  </span>
                </td>
                <td>
                  <span className="q-row q-row-sm">
                    {isToday && row.canRecord && !row.checkInAt && row.status !== 'off' && row.status !== 'suspended' && (
                      <button
                        type="button"
                        className="q-btn q-btn-secondary q-btn-xs"
                        disabled={working}
                        onClick={() => run(() => recordCheckIn({ personId: row.personId }))}
                      >
                        Check in
                      </button>
                    )}
                    {isToday && row.canRecord && row.checkInAt && !row.checkOutAt && (
                      <button
                        type="button"
                        className="q-btn q-btn-secondary q-btn-xs"
                        disabled={working}
                        onClick={() => run(() => recordCheckOut({ personId: row.personId }))}
                      >
                        Check out
                      </button>
                    )}
                    {canCorrect && row.recordId && (
                      <button
                        type="button"
                        className="q-btn q-btn-ghost q-btn-xs"
                        disabled={working}
                        aria-expanded={correctingId === row.recordId}
                        onClick={() => setCorrectingId(correctingId === row.recordId ? null : row.recordId)}
                      >
                        Correct
                      </button>
                    )}
                  </span>
                  {correctingId === row.recordId && row.recordId && (
                    <form
                      className="q-people-form-grid q-attendance-correction"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        run(() => correctAttendance({
                          attendanceId: row.recordId!,
                          checkIn: String(form.get('checkIn') ?? '') || null,
                          checkOut: String(form.get('checkOut') ?? '') || null,
                          status: String(form.get('status') ?? 'present') as AttendanceStatus,
                          reason: String(form.get('reason') ?? ''),
                        }));
                        setCorrectingId(null);
                      }}
                    >
                      <div className="q-field">
                        <label className="q-label" htmlFor={`ci-${row.personId}`}>Check-in</label>
                        <input
                          className="q-input" id={`ci-${row.personId}`} name="checkIn" type="time"
                          defaultValue={timeInputValue(row.checkInAt)} disabled={working}
                        />
                      </div>
                      <div className="q-field">
                        <label className="q-label" htmlFor={`co-${row.personId}`}>Check-out</label>
                        <input
                          className="q-input" id={`co-${row.personId}`} name="checkOut" type="time"
                          defaultValue={timeInputValue(row.checkOutAt)} disabled={working}
                        />
                      </div>
                      <div className="q-field">
                        <label className="q-label" htmlFor={`st-${row.personId}`}>Status</label>
                        <select
                          className="q-input" id={`st-${row.personId}`} name="status" disabled={working}
                          defaultValue={row.status === 'present' || row.status === 'late' ? row.status : 'present'}
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>{sayDayStanding(s)}</option>
                          ))}
                        </select>
                      </div>
                      <div className="q-field">
                        <label className="q-label" htmlFor={`rs-${row.personId}`}>Reason</label>
                        <input className="q-input" id={`rs-${row.personId}`} name="reason" required disabled={working} />
                      </div>
                      <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
                        Save correction
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {visible.length === 0 && <p className="q-dashboard-empty">No employees match</p>}
    </div>
  );
}

export function ManualRecordForm({ employees, defaultDate }: {
  employees: { id: string; name: string }[];
  defaultDate: string;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setSaid(null);
    const form = new FormData(event.currentTarget);
    start(async () => {
      try {
        await recordManual({
          personId: String(form.get('personId') ?? ''),
          date: String(form.get('date') ?? ''),
          checkIn: String(form.get('checkIn') ?? '') || null,
          checkOut: String(form.get('checkOut') ?? '') || null,
          status: (String(form.get('status') ?? '') || null) as AttendanceStatus | null,
          reason: String(form.get('reason') ?? ''),
        });
        setSaid('Recorded');
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <form className="q-stack q-stack-sm" onSubmit={onSubmit} aria-label="Record attendance manually">
      <h3 className="q-reading">Record attendance</h3>
      <div className="q-people-form-grid">
        <div className="q-field">
          <label className="q-label" htmlFor="manual-person">Employee</label>
          <select className="q-input" id="manual-person" name="personId" required disabled={working}>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </div>
        <div className="q-field">
          <label className="q-label" htmlFor="manual-date">Date</label>
          <input className="q-input" id="manual-date" name="date" type="date" required defaultValue={defaultDate} disabled={working} />
        </div>
        <div className="q-field">
          <label className="q-label" htmlFor="manual-in">Check-in</label>
          <input className="q-input" id="manual-in" name="checkIn" type="time" disabled={working} />
        </div>
        <div className="q-field">
          <label className="q-label" htmlFor="manual-out">Check-out</label>
          <input className="q-input" id="manual-out" name="checkOut" type="time" disabled={working} />
        </div>
        <div className="q-field">
          <label className="q-label" htmlFor="manual-status">Status</label>
          <select className="q-input" id="manual-status" name="status" disabled={working} defaultValue="">
            <option value="">From check-in</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{sayDayStanding(s)}</option>
            ))}
          </select>
        </div>
        <div className="q-field">
          <label className="q-label" htmlFor="manual-reason">Reason</label>
          <input className="q-input" id="manual-reason" name="reason" disabled={working} placeholder="Required when changing a recorded day" />
        </div>
      </div>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      {said && <p className="q-note">{said}</p>}
      <div>
        <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
          {working ? 'Recording' : 'Record attendance'}
        </button>
      </div>
    </form>
  );
}
