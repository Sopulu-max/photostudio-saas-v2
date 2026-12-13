import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departments } from '@/weave/team/actions';
import { canManagePeople } from '@/weave/team/shape';

export const dynamic = 'force-dynamic';

export default async function DepartmentsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const depts = await departments();
  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Departments</h1>
          <p className="q-page-subtitle">
            {depts.filter((d) => d.status === 'active').length} active
            {' · '}
            {depts.reduce((n, d) => n + d.memberCount, 0)} employees assigned
          </p>
        </div>
        {canManage && (
          <Link className="q-btn q-btn-primary" href="/team/departments/new">
            <Plus size={17} aria-hidden="true" /> New department
          </Link>
        )}
      </header>

      {depts.length === 0 ? (
        <p className="q-empty">No departments. Create one to start organising the studio.</p>
      ) : (
        <div className="q-dash-table-wrap">
          <table className="q-dash-table">
            <thead>
              <tr>
                <th scope="col">Department</th>
                <th scope="col">Department head</th>
                <th scope="col">Members</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="q-sr">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {depts.map((dept) => (
                <tr key={dept.id}>
                  <td>
                    <Link className="q-dash-table-link q-plain-link" href={`/team/departments/${dept.id}`}>
                      <strong>{dept.name}</strong>
                      {dept.description && <span>{dept.description}</span>}
                    </Link>
                  </td>
                  <td>{dept.headName ?? 'No head assigned'}</td>
                  <td>{dept.memberCount}</td>
                  <td>
                    <span className={dept.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
                      {dept.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="q-dash-open">
                    <Link href={`/team/departments/${dept.id}`} aria-label={`Open ${dept.name}`} className="q-dash-row-go">
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
