import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { team } from '@/weave/team/actions';
import { canManagePeople, employmentStatusOf } from '@/weave/team/shape';
import { DeptForm } from '../DeptForm';

export const dynamic = 'force-dynamic';

export default async function NewDepartmentPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  if (!canManagePeople(who.systemRole as never)) {
    return (
      <div className="q-page q-people-index">
        <header className="q-page-header q-people-heading">
          <div>
            <h1 className="q-page-title">New department</h1>
            <p className="q-page-subtitle">Not permitted</p>
          </div>
        </header>
        <p className="q-note q-note-bad">Only an owner or administrator can create departments.</p>
      </div>
    );
  }

  const members = await team();
  const heads = members
    .filter((m) => employmentStatusOf(m) === 'active')
    .map((m) => ({ id: m.id, name: m.name }));

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">New department</h1>
          <p className="q-page-subtitle">An organisational division of the studio</p>
        </div>
      </header>
      <DeptForm initial={null} heads={heads} />
    </div>
  );
}
