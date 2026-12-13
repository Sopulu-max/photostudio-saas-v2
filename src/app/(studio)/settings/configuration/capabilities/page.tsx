import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { capabilities, domains } from '@/weave/domains/actions';
import { canManagePeople } from '@/weave/team/shape';
import { CapabilitiesManager } from './CapabilitiesManager';

export const dynamic = 'force-dynamic';

export default async function BusinessCapabilitiesPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [capabilityList, domainList] = await Promise.all([capabilities(), domains()]);
  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Capabilities</h1>
          <p className="q-page-subtitle">Named abilities offered by the organisation</p>
        </div>
      </header>

      <CapabilitiesManager
        capabilitiesList={capabilityList}
        domainsList={domainList}
        canManage={canManage}
      />
    </div>
  );
}
