import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { locations } from '@/weave/settings/actions';
import { canManagePeople } from '@/weave/team/shape';
import { LocationsManager } from './LocationsManager';

export const dynamic = 'force-dynamic';

export default async function OrganizationLocationsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const all = await locations();
  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Locations</h1>
          <p className="q-page-subtitle">
            {all.filter((l) => l.status === 'active').length} active
            {' · '}
            {all.length} total
          </p>
        </div>
      </header>

      <LocationsManager locations={all} canManage={canManage} />
    </div>
  );
}
