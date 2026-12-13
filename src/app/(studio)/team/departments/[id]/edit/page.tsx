import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departmentById, team } from '@/weave/team/actions';
import { canManagePeople, employmentStatusOf } from '@/weave/team/shape';
import { DeptForm } from '../../DeptForm';

export const dynamic = 'force-dynamic';

export default async function EditDepartmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  if (!canManagePeople(who.systemRole as never)) redirect('/team/departments');

  const { id } = await params;
  const [dept, members] = await Promise.all([departmentById(id), team()]);
  if (!dept) notFound();

  const heads = members
    .filter((m) => employmentStatusOf(m) === 'active')
    .map((m) => ({ id: m.id, name: m.name }));

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Change department</h1>
          <p className="q-page-subtitle">{dept.name}</p>
        </div>
      </header>
      <DeptForm initial={dept} heads={heads} />
    </div>
  );
}
