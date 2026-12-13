import Link from 'next/link';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import {
  capabilities, domainReadings, domains, serviceCategories,
} from '@/weave/domains/actions';
import { remainingSuggestions } from '@/weave/domains/shape';
import { canManagePeople } from '@/weave/team/shape';
import { DomainsManager } from './DomainsManager';

export const dynamic = 'force-dynamic';

export default async function BusinessDomainsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [domainList, categoryList, capabilityList, readings] = await Promise.all([
    domains(), serviceCategories(), capabilities(), domainReadings(),
  ]);
  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Business Domains</h1>
          <p className="q-page-subtitle">Broad areas of activity, in the organisation&rsquo;s own words</p>
        </div>
      </header>

      <DomainsManager
        domainsList={domainList}
        categories={categoryList}
        capabilitiesList={capabilityList}
        readings={readings}
        suggestions={remainingSuggestions(domainList.map((d) => d.name))}
        canManage={canManage}
      />

      <section className="q-card q-stack q-stack-sm" aria-labelledby="services-offerings-heading">
        <h2 id="services-offerings-heading" className="q-reading">Services &amp; Offerings</h2>
        <p className="q-meta">
          Packages and print products keep their own pages. Domains classify them there.
        </p>
        <div className="q-row q-row-sm">
          <Link href="/packages" className="q-btn q-btn-secondary q-btn-sm">Open Packages</Link>
          <Link href="/store" className="q-btn q-btn-secondary q-btn-sm">Open Print Store</Link>
        </div>
      </section>
    </div>
  );
}
