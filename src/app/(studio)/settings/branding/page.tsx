import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { organization, organizationLogoUrls } from '@/weave/settings/actions';
import { canManagePeople } from '@/weave/team/shape';
import { BrandingForm } from './BrandingForm';

export const dynamic = 'force-dynamic';

export default async function BrandingPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [org, logoUrls] = await Promise.all([organization(), organizationLogoUrls()]);
  if (!org) redirect('/login');

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Branding</h1>
          <p className="q-page-subtitle">How the organisation presents itself publicly</p>
        </div>
      </header>

      <BrandingForm
        organization={org}
        logoUrls={logoUrls}
        canManage={canManagePeople(who.systemRole as never)}
      />
    </div>
  );
}
