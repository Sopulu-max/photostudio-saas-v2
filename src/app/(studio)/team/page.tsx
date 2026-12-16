import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { peopleOverview } from '@/weave/team/attendance';
import { canManagePeople, sayDayStanding } from '@/weave/team/shape';
import { DashboardSection } from '../dashboard/DashboardSection';
import type { DashboardSectionModel } from '@/weave/dashboard/sections';

export const dynamic = 'force-dynamic';

/**
 * The workforce at a glance.
 *
 * Readings off the same records the register and attendance pages draw:
 * headcount, departments, and today as it stands — present, late, absent,
 * not yet in. Every figure is derived at read time; nothing here is stored
 * for the overview's sake.
 */

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: 'numeric', minute: '2-digit', hour12: true,
});

const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
});

function activityLabel(subjectType: string, action: string): string {
  if (subjectType === 'person') {
    switch (action) {
      case 'joined': return 'Employee added';
      case 'left': return 'Employee left';
      case 'rejoined': return 'Employee returned';
      case 'suspended': return 'Employee suspended';
      default: return 'Employee updated';
    }
  }
  if (subjectType === 'department') {
    switch (action) {
      case 'created': return 'Department created';
      case 'deactivated': return 'Department deactivated';
      case 'activated': return 'Department activated';
      default: return 'Department updated';
    }
  }
  if (subjectType === 'position') {
    switch (action) {
      case 'created': return 'Position created';
      case 'deactivated': return 'Position deactivated';
      case 'activated': return 'Position activated';
      default: return 'Position updated';
    }
  }
  switch (action) {
    case 'corrected': return 'Attendance corrected';
    case 'checked_in':
    case 'checked_out':
    case 'recorded': return 'Attendance recorded';
    default: return 'Work schedule changed';
  }
}

function activityHref(subjectType: string, subjectId: string): string {
  if (subjectType === 'person') return `/team/${subjectId}`;
  if (subjectType === 'department') return `/team/departments/${subjectId}`;
  if (subjectType === 'position') return '/team/positions';
  return '/team/attendance';
}

export default async function TeamOverviewPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const overview = await peopleOverview();
  if (!overview) redirect('/login');

  const canManage = canManagePeople(who.systemRole as never);

  const readings: DashboardSectionModel['readings'] = [
    { label: 'Total employees', value: String(overview.total), detail: 'All employee records' },
    { label: 'Active employees', value: String(overview.active), detail: 'Not suspended or left' },
    { label: 'Departments', value: String(overview.departments), detail: 'Active departments' },
    {
      label: 'Present today',
      value: String(overview.presentToday),
      detail: `${overview.lateToday} late · ${overview.notCheckedInToday} not checked in`,
    },
    {
      label: 'Absent today',
      value: String(overview.absentToday),
      detail: 'Working day passed, no record',
      warn: overview.absentToday > 0,
    },
  ];

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Team</h1>
          <p className="q-page-subtitle">
            {overview.active} active {overview.active === 1 ? 'employee' : 'employees'}
            {' · '}
            {overview.departments} {overview.departments === 1 ? 'department' : 'departments'}
          </p>
        </div>
        {canManage && (
          <Link className="q-btn q-btn-primary" href="/team/new">
            <Plus size={17} aria-hidden="true" /> Add employee
          </Link>
        )}
      </header>

      <div className="q-dash-stack">
        <section className="q-card q-dash-section q-dash-span12" aria-labelledby="team-overview-heading">
          <header className="q-dash-section-head">
            <div>
              <p className="q-eyebrow">Workforce</p>
              <h2 id="team-overview-heading" className="q-dashboard-heading">Overview</h2>
              <p className="q-dash-section-reading">
                {overview.presentToday + overview.lateToday} in today
                {overview.absentToday > 0 && ` · ${overview.absentToday} absent`}
              </p>
            </div>
          </header>
          <dl className="q-dash-readings">
            {readings.map((reading) => (
              <div key={reading.label} className="q-dash-reading" data-warn={reading.warn || undefined}>
                <dt>{reading.label}</dt>
                <dd>{reading.value}</dd>
                {reading.detail && <small>{reading.detail}</small>}
              </div>
            ))}
          </dl>
        </section>

        <DashboardSection
          span={12}
          model={{
            id: 'team-today-heading',
            eyebrow: 'Attendance',
            heading: "Today's attendance",
            reading: `${overview.presentToday + overview.lateToday} present or late · ${overview.notCheckedInToday} not checked in`,
            readings: [],
            href: '/team/attendance',
            linkLabel: 'Attendance register',
          }}
        >
          {overview.todayRows.length === 0 ? (
            <p className="q-dashboard-empty">No employees</p>
          ) : (
            <div className="q-dash-table-wrap">
              <table className="q-dash-table">
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col">Department</th>
                    <th scope="col">Check-in</th>
                    <th scope="col">Check-out</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.todayRows.map((row) => (
                    <tr key={row.personId}>
                      <td>
                        <Link className="q-dash-table-link q-plain-link" href={`/team/${row.personId}`}>
                          <strong>{row.name}</strong>
                          <span>{row.positionTitles ?? ''}</span>
                        </Link>
                      </td>
                      <td>{row.departmentNames ?? 'Unassigned'}</td>
                      <td>
                        {row.checkInAt
                          ? <time dateTime={row.checkInAt}>{clock.format(new Date(row.checkInAt))}</time>
                          : '—'}
                      </td>
                      <td>
                        {row.checkOutAt
                          ? <time dateTime={row.checkOutAt}>{clock.format(new Date(row.checkOutAt))}</time>
                          : '—'}
                      </td>
                      <td>
                        <span
                          className={
                            row.status === 'late' || row.status === 'absent' || row.status === 'suspended'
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
          span={4}
          model={{
            id: 'team-departments-heading',
            eyebrow: 'Departments',
            heading: 'Departments',
            reading: `${overview.departments} active`,
            readings: [],
            href: '/team/departments',
            linkLabel: 'Departments',
          }}
        >
          {overview.departmentCounts.length === 0 ? (
            <p className="q-dashboard-empty">No departments</p>
          ) : (
            <ul className="q-dash-team-list">
              {overview.departmentCounts.map((dept) => (
                <li key={dept.id}>
                  <Link href={`/team/departments/${dept.id}`} className="q-dash-team-row q-plain-link">
                    <span className="q-dash-team-meta">
                      <strong>{dept.name}</strong>
                      <span>{dept.status === 'active' ? 'Active' : 'Inactive'}</span>
                    </span>
                    <span className="q-dash-team-load">
                      {dept.count} {dept.count === 1 ? 'member' : 'members'}
                    </span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashboardSection>

        <DashboardSection
          span={8}
          model={{
            id: 'team-activity-heading',
            eyebrow: 'Activity',
            heading: 'Recent activity',
            reading: 'Organisational changes, newest first',
            readings: [],
          }}
        >
          {overview.recentActivity.length === 0 ? (
            <p className="q-dashboard-empty">No activity recorded</p>
          ) : (
            <ul className="q-dash-team-list">
              {overview.recentActivity.map((item) => (
                <li key={item.id}>
                  <Link
                    href={activityHref(item.subjectType, item.subjectId)}
                    className="q-dash-team-row q-plain-link"
                  >
                    <span className="q-dash-team-meta">
                      <strong>{activityLabel(item.subjectType, item.action)}{item.subjectName ? ` · ${item.subjectName}` : ''}</strong>
                      <span>
                        {item.actorName ?? 'System'}
                        {' · '}
                        <time dateTime={item.at}>{day.format(new Date(item.at))}</time>
                      </span>
                    </span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashboardSection>
      </div>
    </div>
  );
}
