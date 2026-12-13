import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departments, positions, team } from '@/weave/team/actions';
import { canManagePeople, sayTeam } from '@/weave/team/shape';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { PeopleRegister } from '../PeopleRegister';

export const dynamic = 'force-dynamic';

/**
 * The people directory.
 *
 * Employees, with the department, position and contact detail a studio
 * reaches for first. Everything here is derived from edges: a booking is
 * what makes somebody crew, a department is what groups them, employment
 * timestamps are what say whether they still work here.
 */
export default async function PeoplePage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [members, depts, pos] = await Promise.all([team(), departments(), positions()]);
  const faces = await avatarUrls(who.studioId, members.map((m) => m.avatarPath));
  const faceByPerson = Object.fromEntries(
    members.map((m) => [m.id, m.avatarPath ? faces.get(m.avatarPath) ?? null : null]),
  );

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">People</h1>
          <p className="q-page-subtitle">{sayTeam(members)}</p>
        </div>
      </header>

      <PeopleRegister
        members={members}
        faces={faceByPerson}
        departmentOptions={depts.map((d) => ({ id: d.id, name: d.name }))}
        positionOptions={pos.map((p) => ({ id: p.id, title: p.title, departmentId: p.departmentId }))}
        canManage={canManagePeople(who.systemRole as never)}
      />
    </div>
  );
}
