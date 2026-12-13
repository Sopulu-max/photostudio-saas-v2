import Link from 'next/link';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { members } from '@/weave/settings/actions';
import { ROLE_CAPABILITIES } from '@/weave/settings/shape';

export const dynamic = 'force-dynamic';

export default async function RolesPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const all = await members();

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Roles &amp; Permissions</h1>
          <p className="q-page-subtitle">What application access allows — separate from anybody&apos;s job</p>
        </div>
      </header>

      <div className="q-dash-stack">
        <div className="q-dash-bookings-types">
          {ROLE_CAPABILITIES.map(({ role, label, capabilities }) => {
            const holders = all.filter((m) => m.systemRole === role);
            return (
              <section key={role} className="q-card q-profile-card" aria-labelledby={`role-${role}-heading`}>
                <header>
                  <h2 id={`role-${role}-heading`} className="q-reading">{label}</h2>
                  <p className="q-meta">
                    {holders.length} {holders.length === 1 ? 'member' : 'members'}
                  </p>
                </header>
                <ul className="q-dash-team-list">
                  {capabilities.map((capability) => (
                    <li key={capability} className="q-dash-team-row">
                      <span className="q-dash-team-meta"><span>{capability}</span></span>
                    </li>
                  ))}
                </ul>
                {holders.length > 0 && (
                  <p className="q-meta">
                    {holders.map((m, i) => (
                      <span key={m.personId}>
                        {i > 0 && ', '}
                        <Link className="q-auth-link" href={`/team/${m.personId}`}>{m.name}</Link>
                      </span>
                    ))}
                  </p>
                )}
              </section>
            );
          })}
        </div>

        <p className="q-meta">
          Positions and departments describe the work; system roles describe application access.
          A Lead Photographer is Staff here unless an owner assigns more.
        </p>
      </div>
    </div>
  );
}
