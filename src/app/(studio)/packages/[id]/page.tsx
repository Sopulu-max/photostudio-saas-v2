import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { onePackage } from '@/weave/packages/actions';
import { isPublished } from '@/weave/packages/shape';
import { mediaForPackages } from '@/weave/packages/media';
import { elementsForPackages } from '@/weave/packages/elementActions';
import { deliverables } from '@/weave/deliverables/actions';
import { deliverableSamples } from '@/weave/deliverables/queries';
import { includedDeliverableIds } from '@/weave/packages/elements';
import { ArrowUpRight } from 'lucide-react';
import { CustomerPackagePage } from '@/app/s/[slug]/[packageId]/CustomerPackagePage';
import { myStudioFront } from '@/weave/bookings/requests';
import { domains, packageClassification, serviceCategories } from '@/weave/domains/actions';
import { Classification } from './Classification';

export const dynamic = 'force-dynamic';

/**
 * One package, as the studio made it.
 *
 * IT SHOWS THE OFFER ITSELF — the same component the designer builds with,
 * handed none of the handles. There was a hand-written page here for a
 * moment: a list of sections, a count beside each deliverable, borrowed row
 * classes, and a line claiming every package "opens a plain gallery" because
 * it passed `null` where the template belonged. A package already has a
 * rendering, and it is a good one. A second is a second thing to keep right,
 * and it was already wrong.
 *
 * `/packages/<id>` used to BE the designer, so clicking a card dropped a
 * studio into a two-column editor and never showed it the thing it had made.
 * Building is at `/packages/<id>/edit`.
 */
export default async function PackagePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;

  /* All at once: none of these needs the package row, only the id in the
   * URL, and a chain of round trips is what the press was waiting on. */
  const [pack, media, elements, catalogue, front, domainList, categoryList, classification] = await Promise.all([
    onePackage(id), mediaForPackages([id]), elementsForPackages([id]), deliverables(), myStudioFront(),
    domains(), serviceCategories(), packageClassification(id),
  ]);
  if (!pack) notFound();
  /* The current category stays selectable even when since deactivated, so
   * saving the card never silently clears a classification nobody touched. */
  const selectableCategories = categoryList.filter(
    (c) => c.status === 'active' || c.id === classification.serviceCategoryId,
  );
  const samples = await deliverableSamples(who.studioId, includedDeliverableIds(elements));

  return (
    <div className="q-page q-page-wide">
      <header className="q-page-header">
        <div>
          {/* The studio's own name for it, exactly as typed. */}
          <h1 className="q-page-title">{pack.name}</h1>
          {/* Whether a client can book it. A thing that happened, not a state. */}
          <p className="q-page-subtitle">
            {isPublished(pack) ? 'Published' : 'Draft'}
          </p>
        </div>

        <div className="q-package-work-actions">
          {isPublished(pack) && front?.slug && <Link className="q-btn q-btn-secondary q-btn-sm q-package-next"
            href={`/s/${front.slug}/${pack.id}`}>View published package <ArrowUpRight size={15} aria-hidden="true" /></Link>}
          <Link className="q-btn q-btn-primary q-btn-sm" href={`/packages/${pack.id}/edit`}>Edit package</Link>
        </div>
      </header>

      <CustomerPackagePage studioName={who.studioName} packageId={pack.id} content={{
        name: pack.name, about: pack.about ?? '', price: pack.price === null ? '' : String(pack.price / 100),
        currency: pack.currency, elements, media, catalogue, productSamples: samples,
      }} />

      <Classification
        packageId={pack.id}
        domainsList={domainList}
        categories={selectableCategories}
        selectedDomainIds={classification.domainIds}
        serviceCategoryId={classification.serviceCategoryId}
      />
    </div>
  );
}
