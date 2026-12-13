import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { departments, positions, readMember, team } from '@/weave/team/actions';
import { workSchedules } from '@/weave/team/attendance';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { roleSuggestions } from '@/weave/library/queries';
import { employmentStatusOf } from '@/weave/team/shape';
import { EditMember } from './EditMember';

export const dynamic = 'force-dynamic';

/**
 * Changing somebody who works here.
 *
 * Its own page. The profile is for looking at a person — their picture, what
 * they do, what they are carrying — and a form the height of the screen under
 * their name turned that into a settings screen.
 */
export default async function EditMemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;
  const member = await readMember(id);
  if (!member) notFound();

  const [faces, roles, depts, pos, members, schedules] = await Promise.all([
    avatarUrls(who.studioId, [member.avatarPath]),
    roleSuggestions(who.studioId),
    departments(),
    positions(),
    team(),
    workSchedules(),
  ]);
  const face = member.avatarPath ? faces.get(member.avatarPath) ?? null : null;

  return (
    <div className="q-page q-page-narrow">
      <header className="q-page-header">
        {/*
          * "Back to them" was a link label with a pronoun in it, which is the
          * rule this project breaks most. A label names the thing it goes to,
          * so it carries the person's name — and the title says what the page
          * is for rather than repeating the name underneath it.
          */}
        <div>
          <h1 className="q-page-title">Change</h1>
          <p className="q-page-subtitle">
            <Link className="q-auth-link" href={`/team/${member.id}`}>{member.name}</Link>
          </p>
        </div>
      </header>

      <EditMember
        member={member}
        face={face}
        roles={roles}
        departments={depts.filter((d) => d.status === 'active').map((d) => ({ id: d.id, name: d.name }))}
        positions={pos.filter((p) => p.status === 'active').map((p) => ({ id: p.id, title: p.title, departmentId: p.departmentId }))}
        managers={members
          .filter((m) => m.id !== member.id && employmentStatusOf(m) === 'active')
          .map((m) => ({ id: m.id, name: m.name }))}
        schedules={schedules}
        canAssignSystemRole={who.systemRole === 'owner'}
      />
    </div>
  );
}
