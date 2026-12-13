import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { organization } from '@/weave/settings/actions';
import { canManagePeople } from '@/weave/team/shape';
import { OrgProfileForm } from './OrgProfileForm';

export const dynamic = 'force-dynamic';

const READ_ONLY_FIELDS: { label: string; pick: (org: NonNullable<Awaited<ReturnType<typeof organization>>>) => string | null }[] = [
  { label: 'Trading name', pick: (o) => o.tradingName },
  { label: 'Legal business name', pick: (o) => o.legalName },
  { label: 'Organization type', pick: (o) => o.organizationType },
  { label: 'Official email', pick: (o) => o.officialEmail },
  { label: 'Phone number', pick: (o) => o.phone },
  { label: 'Website', pick: (o) => o.website },
  { label: 'City', pick: (o) => o.city },
  { label: 'State', pick: (o) => o.state },
  { label: 'Country', pick: (o) => o.country },
  { label: 'Registration number', pick: (o) => o.registrationNumber },
  { label: 'Tax identification number', pick: (o) => o.taxId },
];

export default async function OrganizationProfilePage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const org = await organization();
  if (!org) redirect('/login');

  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Organization</h1>
          <p className="q-page-subtitle">
            {org.name}
            {org.slug && ` · /${org.slug}`}
          </p>
        </div>
      </header>

      {canManage ? (
        <OrgProfileForm organization={org} />
      ) : (
        <section className="q-card q-profile-card" aria-label="Organization identity">
          <dl className="q-profile-contact">
            {READ_ONLY_FIELDS.map(({ label, pick }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{pick(org) ?? <span className="q-profile-absent">Not set</span>}</dd>
              </div>
            ))}
            {org.description && (
              <div>
                <dt>Business description</dt>
                <dd>{org.description}</dd>
              </div>
            )}
            {org.address && (
              <div>
                <dt>Business address</dt>
                <dd>{org.address}</dd>
              </div>
            )}
          </dl>
          <p className="q-meta">Only an owner or administrator can change these details.</p>
        </section>
      )}
    </div>
  );
}
