import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departments, team } from '@/weave/team/actions';
import {
  attendanceForDate, attendanceHistory, monthlySummaries, workSchedules,
} from '@/weave/team/attendance';
import {
  canManagePeople, canRecordAttendance, employmentStatusOf, sayDayStanding,
  type AttendanceStatus,
} from '@/weave/team/shape';
import { DashboardSection } from '../../dashboard/DashboardSection';
import { AttendanceRegister, ManualRecordForm, ScheduleManager } from './AttendanceControls';

export const dynamic = 'force-dynamic';

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric', minute: '2-digit', hour12: true,
});

const dayOf = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
});

function validDate(value: string | string[] | undefined, fallback: string): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}

function validMonth(value: string | string[] | undefined, fallback: string): string {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) ? value : fallback;
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string | string[];
    dept?: string | string[];
    month?: string | string[];
    emp?: string | string[];
    from?: string | string[];
    to?: string | string[];
    status?: string | string[];
  }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const params = await searchParams;
  const today = new Date().toLocaleDateString('en-CA');
  const date = validDate(params.date, today);
  const month = validMonth(params.month, today.slice(0, 7));
  const departmentId = typeof params.dept === 'string' && params.dept ? params.dept : null;
  const historyFrom = validDate(params.from, `${month}-01`);
  const historyTo = validDate(params.to, today <= `${month}-28` ? today : `${month}-28`);
  const historyStatus = (typeof params.status === 'string' && params.status
    ? params.status as AttendanceStatus
    : null);
  const historyPerson = typeof params.emp === 'string' && params.emp ? params.emp : null;

  const [todayRows, rows, summaries, history, depts, schedules, members] = await Promise.all([
    attendanceForDate(today),
    attendanceForDate(date, { departmentId }),
    monthlySummaries(month),
    attendanceHistory({
      personId: historyPerson,
      departmentId,
      from: historyFrom,
      to: historyTo,
      status: historyStatus,
    }),
    departments(),
    workSchedules(),
    team(),
  ]);

  const canManage = canManagePeople(who.systemRole as never);
  const canCorrect = canRecordAttendance(who.systemRole as never);
  const employees = members
    .filter((m) => employmentStatusOf(m) !== 'inactive')
    .map((m) => ({ id: m.id, name: m.name }));

  const present = todayRows.filter((r) => r.status === 'present' || r.status === 'late').length;
  const absent = todayRows.filter((r) => r.status === 'absent').length;
  const late = todayRows.filter((r) => r.status === 'late').length;
  const notIn = todayRows.filter((r) => r.status === 'not-checked-in').length;

  const readings = [
    { label: 'Present today', value: String(present), detail: 'Checked in' },
    { label: 'Absent today', value: String(absent), detail: 'Expected, no record', warn: absent > 0 },
    { label: 'Late today', value: String(late), detail: 'After start plus grace' },
    { label: 'Not checked in', value: String(notIn), detail: 'Expected later' },
  ];

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Attendance</h1>
          <p className="q-page-subtitle">
            {present} in · {absent} absent · {late} late today
          </p>
        </div>
      </header>

      <dl className="q-dash-readings q-profile-readings">
        {readings.map((reading) => (
          <div key={reading.label} className="q-dash-reading" data-warn={reading.warn || undefined}>
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            <small>{reading.detail}</small>
          </div>
        ))}
      </dl>

      <div className="q-dash-stack">
        <DashboardSection
          span={12}
          model={{
            id: 'attendance-register-heading',
            eyebrow: 'Daily register',
            heading: 'Attendance register',
            reading: `${dayOf.format(new Date(`${date}T00:00:00Z`))} · ${rows.length} employees`,
            readings: [],
          }}
        >
          <form className="q-row q-row-sm" method="get" aria-label="Register filters">
            <label className="q-people-filter">
              <span className="q-people-facet-label">Date</span>
              <input
                className="q-input q-input-sm q-people-filter-select"
                type="date" name="date" defaultValue={date} aria-label="Register date"
              />
            </label>
            <label className="q-people-filter">
              <span className="q-people-facet-label">Department</span>
              <select
                className="q-input q-input-sm q-people-filter-select"
                name="dept" defaultValue={departmentId ?? ''} aria-label="Department filter"
              >
                <option value="">All departments</option>
                {depts.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <button className="q-btn q-btn-secondary q-btn-sm" type="submit">Show</button>
          </form>

          {canCorrect && <ManualRecordForm employees={employees} defaultDate={date} />}

          <AttendanceRegister rows={rows} date={date} today={today} canCorrect={canCorrect} />
        </DashboardSection>

        <DashboardSection
          span={12}
          model={{
            id: 'attendance-month-heading',
            eyebrow: 'Monthly summary',
            heading: 'Monthly summary',
            reading: month,
            readings: [],
          }}
        >
          <form className="q-row q-row-sm" method="get" aria-label="Month filter">
            <label className="q-people-filter">
              <span className="q-people-facet-label">Month</span>
              <input
                className="q-input q-input-sm q-people-filter-select"
                type="month" name="month" defaultValue={month} aria-label="Summary month"
              />
            </label>
            <button className="q-btn q-btn-secondary q-btn-sm" type="submit">Show</button>
          </form>

          {summaries.length === 0 ? (
            <p className="q-dashboard-empty">No employees in this month</p>
          ) : (
            <div className="q-dash-table-wrap">
              <table className="q-dash-table">
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col">Department</th>
                    <th scope="col">Present</th>
                    <th scope="col">Late</th>
                    <th scope="col">Absent</th>
                    <th scope="col">Half-days</th>
                    <th scope="col">On leave</th>
                    <th scope="col">Recorded working days</th>
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((row) => (
                    <tr key={row.personId}>
                      <td><strong>{row.name}</strong></td>
                      <td>{row.departmentName ?? 'Unassigned'}</td>
                      <td>{row.summary.present}</td>
                      <td>{row.summary.late}</td>
                      <td>{row.summary.absent}</td>
                      <td>{row.summary.halfDay}</td>
                      <td>{row.summary.onLeave}</td>
                      <td>{row.summary.recordedWorkingDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DashboardSection>

        <DashboardSection
          span={12}
          model={{
            id: 'attendance-history-heading',
            eyebrow: 'History',
            heading: 'Attendance history',
            reading: `${historyFrom} to ${historyTo}`,
            readings: [],
          }}
        >
          <form className="q-row q-row-sm" method="get" aria-label="History filters">
            <label className="q-people-filter">
              <span className="q-people-facet-label">Employee</span>
              <select
                className="q-input q-input-sm q-people-filter-select"
                name="emp" defaultValue={historyPerson ?? ''} aria-label="Employee filter"
              >
                <option value="">All employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </label>
            <label className="q-people-filter">
              <span className="q-people-facet-label">From</span>
              <input
                className="q-input q-input-sm q-people-filter-select"
                type="date" name="from" defaultValue={historyFrom} aria-label="From date"
              />
            </label>
            <label className="q-people-filter">
              <span className="q-people-facet-label">To</span>
              <input
                className="q-input q-input-sm q-people-filter-select"
                type="date" name="to" defaultValue={historyTo} aria-label="To date"
              />
            </label>
            <label className="q-people-filter">
              <span className="q-people-facet-label">Status</span>
              <select
                className="q-input q-input-sm q-people-filter-select"
                name="status" defaultValue={historyStatus ?? ''} aria-label="Status filter"
              >
                <option value="">All statuses</option>
                {(['present', 'late', 'half-day', 'on-leave', 'absent'] as AttendanceStatus[]).map((s) => (
                  <option key={s} value={s}>{sayDayStanding(s)}</option>
                ))}
              </select>
            </label>
            <button className="q-btn q-btn-secondary q-btn-sm" type="submit">Show</button>
          </form>

          {history.length === 0 ? (
            <p className="q-dashboard-empty">No attendance recorded in this range</p>
          ) : (
            <div className="q-dash-table-wrap">
              <table className="q-dash-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Employee</th>
                    <th scope="col">Department</th>
                    <th scope="col">Check-in</th>
                    <th scope="col">Check-out</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((row) => (
                    <tr key={row.id}>
                      <td>{dayOf.format(new Date(`${row.date}T00:00:00Z`))}</td>
                      <td><strong>{row.personName}</strong></td>
                      <td>{row.departmentName ?? 'Unassigned'}</td>
                      <td>{row.checkInAt ? clock.format(new Date(row.checkInAt)) : '—'}</td>
                      <td>{row.checkOutAt ? clock.format(new Date(row.checkOutAt)) : '—'}</td>
                      <td>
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DashboardSection>

        <DashboardSection
          span={12}
          model={{
            id: 'attendance-schedules-heading',
            eyebrow: 'Work schedules',
            heading: 'Work schedules',
            reading: `${schedules.filter((s) => s.status === 'active').length} active`,
            readings: [],
          }}
        >
          <ScheduleManager schedules={schedules} canManage={canManage} />
        </DashboardSection>
      </div>
    </div>
  );
}
