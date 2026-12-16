import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { PersonAvatar } from '@/components/PersonAvatar';
import { whoIsAsking } from '@/weave/studio';
import { departments, positions, team } from '@/weave/team/actions';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { canManagePeople, departmentNamesOf, employmentStatusOf } from '@/weave/team/shape';
import { EmploymentStatusTag } from '../../PeopleRegister';
import { PositionAssignForm, PositionForm, PositionRemoveButton, PositionStatusButton } from '../PositionForm';

export const dynamic = 'force-dynamic';

export default async function PositionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;
  const [all, members, depts] = await Promise.all([positions(), team(), departments()]);
  const position = all.find((p) => p.id === id);
  if (!position) notFound();

  const faces = await avatarUrls(who.studioId, members.map((m) => m.avatarPath));
  const faceOf = (m: (typeof members)[number]) => (m.avatarPath ? faces.get(m.avatarPath) ?? null : null);
  const canManage = canManagePeople(who.systemRole as never);
  const holders = members.filter((m) => m.positions.some((p) => p.id === position.id));
  const assignable = members
    .filter((m) => employmentStatusOf(m) === 'active' && !m.positions.some((p) => p.id === position.id))
    .map((m) => ({ id: m.id, name: m.name }));

  const readings = [
    { label: 'Employees', value: String(position.employeeCount), detail: 'Holding this position' },
    { label: 'Department', value: position.departmentName ?? '—' },
    { label: 'Status', value: position.status === 'active' ? 'Active' : 'Inactive' },
  ];

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <p className="q-eyebrow">
            <Link className="q-profile-back" href="/team/positions">Positions</Link>
          </p>
          <h1 className="q-page-title">{position.title}</h1>
          <p className="q-page-subtitle">
            {position.description ?? 'No description given'}
          </p>
        </div>
        {canManage && <PositionStatusButton id={position.id} status={position.status} />}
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
        <section className="q-card q-profile-card q-dash-span8" aria-labelledby="position-holders-heading">
          <header>
            <h2 id="position-holders-heading" className="q-reading">
              {position.employeeCount} {position.employeeCount === 1 ? 'employee' : 'employees'}
            </h2>
          </header>

          {canManage && (
            <PositionAssignForm
              positionId={position.id}
              departmentName={position.departmentName}
              employees={assignable}
            />
          )}

          {holders.length === 0 ? (
            <p className="q-dashboard-empty">No employees hold this position</p>
          ) : (
            <ul className="q-dash-team-list">
              {holders.map((member) => (
                <li key={member.id} className="q-row q-row-between">
                  <Link href={`/team/${member.id}`} className="q-dash-team-row q-plain-link q-position-holder-link">
                    <PersonAvatar name={member.name} url={faceOf(member)} />
                    <span className="q-dash-team-meta">
                      <strong>{member.name}</strong>
                      <span>{departmentNamesOf(member) ?? 'Unassigned'}</span>
                    </span>
                    <EmploymentStatusTag member={member} />
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                  {canManage && <PositionRemoveButton personId={member.id} positionId={position.id} />}
                </li>
              ))}
            </ul>
          )}
        </section>

        {canManage && (
          <aside className="q-dash-span4" aria-label="Change position">
            <PositionForm
              departments={depts.map((d) => ({ id: d.id, name: d.name }))}
              initial={position}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
