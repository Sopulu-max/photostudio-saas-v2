import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departments } from '@/weave/team/actions';
import { canManagePeople } from '@/weave/team/shape';
import { PositionForm } from '../PositionForm';

export const dynamic = 'force-dynamic';

export default async function NewPositionPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  if (!canManagePeople(who.systemRole as never)) {
    return (
      <div className="q-page q-people-index">
        <header className="q-page-header q-people-heading">
          <div>
            <h1 className="q-page-title">New position</h1>
            <p className="q-page-subtitle">Not permitted</p>
          </div>
        </header>
        <p className="q-note q-note-bad">Only an owner or administrator can create positions.</p>
      </div>
    );
  }

  const depts = await departments();

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">New position</h1>
          <p className="q-page-subtitle">A job inside a department</p>
        </div>
      </header>
      <DeptFormWrap departments={depts} />
    </div>
  );
}

function DeptFormWrap({ departments: depts }: { departments: Awaited<ReturnType<typeof departments>> }) {
  return (
    <PositionForm
      departments={depts.map((d) => ({ id: d.id, name: d.name }))}
      initial={null}
    />
  );
}
