import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { positions } from '@/weave/team/actions';
import { canManagePeople } from '@/weave/team/shape';

export const dynamic = 'force-dynamic';

export default async function PositionsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const pos = await positions();
  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Positions</h1>
          <p className="q-page-subtitle">
            {pos.filter((p) => p.status === 'active').length} active
            {' · '}
            {pos.reduce((n, p) => n + p.employeeCount, 0)} assignments
          </p>
        </div>
        {canManage && (
          <Link className="q-btn q-btn-primary" href="/team/positions/new">
            <Plus size={17} aria-hidden="true" /> New position
          </Link>
        )}
      </header>

      {pos.length === 0 ? (
        <p className="q-empty">No positions. Create one inside a department.</p>
      ) : (
        <div className="q-dash-table-wrap">
          <table className="q-dash-table">
            <thead>
              <tr>
                <th scope="col">Position</th>
                <th scope="col">Department</th>
                <th scope="col">Employees</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="q-sr">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {pos.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link className="q-dash-table-link q-plain-link" href={`/team/positions/${p.id}`}>
                      <strong>{p.title}</strong>
                      {p.description && <span>{p.description}</span>}
                    </Link>
                  </td>
                  <td>{p.departmentName ?? '—'}</td>
                  <td>{p.employeeCount}</td>
                  <td>
                    <span className={p.status === 'active' ? 'q-dash-status' : 'q-dash-status q-dash-status-warn'}>
                      {p.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="q-dash-open">
                    <Link href={`/team/positions/${p.id}`} aria-label={`Open ${p.title}`} className="q-dash-row-go">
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
