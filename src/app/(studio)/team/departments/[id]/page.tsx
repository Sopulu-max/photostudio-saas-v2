import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { whoIsAsking } from '@/weave/studio';
import { departmentById, positions, team } from '@/weave/team/actions';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { canManagePeople, employmentStatusOf, positionTitlesOf } from '@/weave/team/shape';
import { EmploymentStatusTag } from '../../PeopleRegister';
import { DeptAssignForm, DeptStatusButton } from '../DeptTools';

export const dynamic = 'force-dynamic';

export default async function DepartmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;
  const [dept, members, pos] = await Promise.all([departmentById(id), team(), positions()]);
  if (!dept) notFound();

  const faces = await avatarUrls(who.studioId, members.map((m) => m.avatarPath));
  const faceOf = (m: (typeof members)[number]) => (m.avatarPath ? faces.get(m.avatarPath) ?? null : null);
  const canManage = canManagePeople(who.systemRole as never);

  const mine = members.filter((m) => m.departments.some((d) => d.id === dept.id));
  const deptPositions = pos.filter((p) => p.departmentId === dept.id);
  const assignable = members
    .filter((m) => employmentStatusOf(m) === 'active' && !m.departments.some((d) => d.id === dept.id))
    .map((m) => ({ id: m.id, name: m.name }));

  const readings = [
    { label: 'Employees', value: String(dept.memberCount), detail: 'Active members' },
    { label: 'Positions', value: String(deptPositions.length), detail: 'Configured in this department' },
    { label: 'Department head', value: dept.headName ?? 'None assigned' },
    { label: 'Status', value: dept.status === 'active' ? 'Active' : 'Inactive' },
  ];

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <p className="q-eyebrow">
            <Link className="q-profile-back" href="/team/departments">Departments</Link>
          </p>
          <h1 className="q-page-title">{dept.name}</h1>
          <p className="q-page-subtitle">
            {dept.description ?? 'No description given'}
          </p>
        </div>
        {canManage && (
          <div className="q-row q-row-sm">
            <Link className="q-btn q-btn-secondary q-btn-sm" href={`/team/departments/${dept.id}/edit`}>
              Change details
            </Link>
            <DeptStatusButton id={dept.id} status={dept.status} />
          </div>
        )}
      </header>

      <dl className="q-dash-readings q-profile-readings">
        {readings.map((reading) => (
          <div key={reading.label} className="q-dash-reading">
            <dt>{reading.label}</dt>
            <dd>{reading.value}</dd>
            {'detail' in reading && reading.detail && <small>{reading.detail}</small>}
          </div>
        ))}
      </dl>

      <div className="q-profile-grid">
        <aside className="q-card q-profile-card q-dash-span4" aria-labelledby="dept-positions-heading">
          <header>
            <h2 id="dept-positions-heading" className="q-reading">Positions</h2>
          </header>
          {deptPositions.length === 0 ? (
            <p className="q-dashboard-empty">No positions in this department</p>
          ) : (
            <ul className="q-dash-team-list">
              {deptPositions.map((p) => (
                <li key={p.id}>
                  <Link href={`/team/positions/${p.id}`} className="q-dash-team-row q-plain-link">
                    <span className="q-dash-team-meta">
                      <strong>{p.title}</strong>
                      <span>{p.status === 'active' ? 'Active' : 'Inactive'}</span>
                    </span>
                    <span className="q-dash-team-load">
                      {p.employeeCount} {p.employeeCount === 1 ? 'employee' : 'employees'}
                    </span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <Link className="q-auth-link" href="/team/positions/new">New position</Link>
          )}
        </aside>

        <section className="q-card q-profile-card q-dash-span8" aria-labelledby="dept-members-heading">
          <header>
            <h2 id="dept-members-heading" className="q-reading">
              {dept.memberCount} {dept.memberCount === 1 ? 'employee' : 'employees'}
            </h2>
          </header>

          {canManage && <DeptAssignForm departmentId={dept.id} employees={assignable} />}

          {mine.length === 0 ? (
            <p className="q-dashboard-empty">No employees assigned</p>
          ) : (
            <ul className="q-dash-team-list">
              {mine.map((member) => (
                <li key={member.id}>
                  <Link href={`/team/${member.id}`} className="q-dash-team-row q-plain-link">
                    <PersonAvatar name={member.name} url={faceOf(member)} />
                    <span className="q-dash-team-meta">
                      <strong>{member.name}</strong>
                      <span>{positionTitlesOf(member) ?? 'No position'}</span>
                    </span>
                    <EmploymentStatusTag member={member} />
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
