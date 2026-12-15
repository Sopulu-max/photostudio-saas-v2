import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departments, positions, team } from '@/weave/team/actions';
import { organization } from '@/weave/settings/actions';
import { canManagePeople, employmentStatusOf } from '@/weave/team/shape';
import { AddEmployee } from './AddEmployee';

export const dynamic = 'force-dynamic';

export default async function NewEmployeePage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const canManage = canManagePeople(who.systemRole as never);

  if (!canManage) {
    return (
      <div className="q-page q-people-index">
        <header className="q-page-header q-people-heading">
          <div>
            <h1 className="q-page-title">Add employee</h1>
            <p className="q-page-subtitle">Not permitted</p>
          </div>
        </header>
        <p className="q-note q-note-bad">Only an owner or administrator can add employees.</p>
      </div>
    );
  }

  const [depts, pos, members, org] = await Promise.all([
    departments(), positions(), team(), organization(),
  ]);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Add employee</h1>
          <p className="q-page-subtitle">A new person who works here</p>
        </div>
      </header>

      <AddEmployee
        departments={depts.filter((d) => d.status === 'active').map((d) => ({ id: d.id, name: d.name }))}
        positions={pos.filter((p) => p.status === 'active').map((p) => ({ id: p.id, title: p.title, departmentId: p.departmentId }))}
        managers={members
          .filter((m) => employmentStatusOf(m) === 'active')
          .map((m) => ({ id: m.id, name: m.name }))}
        defaultDays={org && org.openingHours.length > 0 ? org.openingHours.map((e) => e.day) : [1, 2, 3, 4, 5]}
        canAssignSystemRole={who.systemRole === 'owner'}
      />
    </div>
  );
}
