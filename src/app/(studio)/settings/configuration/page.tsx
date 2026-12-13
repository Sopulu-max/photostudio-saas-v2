import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { organization } from '@/weave/settings/actions';
import { canManagePeople } from '@/weave/team/shape';
import { ConfigurationForm } from './ConfigurationForm';

export const dynamic = 'force-dynamic';

export default async function BusinessConfigurationPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const org = await organization();
  if (!org) redirect('/login');

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Business Configuration</h1>
          <p className="q-page-subtitle">How this organisation runs, day to day</p>
        </div>
      </header>

      <ConfigurationForm
        organization={org}
        timezones={Intl.supportedValuesOf('timeZone')}
        canManage={canManagePeople(who.systemRole as never)}
      />
    </div>
  );
}
