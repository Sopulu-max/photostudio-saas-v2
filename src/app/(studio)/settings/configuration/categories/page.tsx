import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { domains, serviceCategories } from '@/weave/domains/actions';
import { canManagePeople } from '@/weave/team/shape';
import { CategoriesManager } from './CategoriesManager';

export const dynamic = 'force-dynamic';

export default async function ServiceCategoriesPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [categoryList, domainList] = await Promise.all([serviceCategories(), domains()]);
  const canManage = canManagePeople(who.systemRole as never);

  return (
    <div className="q-page q-people-index">
      <header className="q-page-header q-people-heading">
        <div>
          <h1 className="q-page-title">Service Categories</h1>
          <p className="q-page-subtitle">How offerings are grouped inside each domain</p>
        </div>
      </header>

      <CategoriesManager
        categories={categoryList}
        domainsList={domainList}
        canManage={canManage}
      />
    </div>
  );
}
