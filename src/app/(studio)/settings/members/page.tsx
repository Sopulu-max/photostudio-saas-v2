import Link from 'next/link';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { members } from '@/weave/settings/actions';
import { sayEmploymentStatus, saySystemRole } from '@/weave/team/shape';
import { MemberRoleSelect } from './MemberRoleSelect';

export const dynamic = 'force-dynamic';

const joinedDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

export default async function MembersPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const all = await members();
  const isOwner = who.systemRole === 'owner';

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Members</h1>
          <p className="q-page-subtitle">
            {all.length} {all.length === 1 ? 'person with' : 'people with'} application access
          </p>
        </div>
      </header>

      {all.length === 0 ? (
        <p className="q-empty">No members yet</p>
      ) : (
        <div className="q-dash-table-wrap">
          <table className="q-dash-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">System role</th>
                <th scope="col">Department</th>
                <th scope="col">Position</th>
                <th scope="col">Employment</th>
                <th scope="col">Joined</th>
              </tr>
            </thead>
            <tbody>
              {all.map((member) => (
                <tr key={member.personId}>
                  <td>
                    <Link className="q-dash-table-link q-plain-link" href={`/team/${member.personId}`}>
                      <strong>{member.name}</strong>
                      <span>{member.email ?? member.phone ?? 'No contact details'}</span>
                    </Link>
                  </td>
                  <td>
                    <MemberRoleSelect
                      personId={member.personId}
                      role={member.systemRole}
                      canAssign={isOwner}
                    />
                    {!isOwner && <span className="q-sr">{saySystemRole(member.systemRole)}</span>}
                  </td>
                  <td>{member.departmentNames.join(', ') || 'Unassigned'}</td>
                  <td>{member.positionTitles.join(', ') || 'No position'}</td>
                  <td>
                    <span className="q-team-status" data-status={member.employmentStatus}>
                      {sayEmploymentStatus(member.employmentStatus)}
                    </span>
                  </td>
                  <td>
                    <time dateTime={member.joinedAt}>{joinedDay.format(new Date(member.joinedAt))}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="q-meta">
        Members are employees with application accounts. People without accounts work here without signing in;
        their access arrives with an invitation, not with a position.
      </p>
    </div>
  );
}
