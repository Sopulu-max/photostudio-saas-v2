import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { onePackage } from '@/weave/packages/actions';
import { mediaForPackages } from '@/weave/packages/media';
import { elementsForPackages } from '@/weave/packages/elementActions';
import { deliverables } from '@/weave/deliverables/actions';
import { deliverableSamples } from '@/weave/deliverables/queries';
import { includedDeliverableIds } from '@/weave/packages/elements';
import { priceLists } from '@/weave/store/actions';
import { myStudioFront } from '@/weave/bookings/requests';
import { Designer } from './Designer';

export const dynamic = 'force-dynamic';

/**
 * Building a package.
 *
 * Its own page, because opening a package should show the package. This was
 * what `/packages/<id>` did, so clicking a card put a studio straight into a
 * two-column editor — the thing it had made was never shown to it at all.
 */
export default async function PackageDesignerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;

  /*
   * ALL AT ONCE. This read the package, waited for it, and only then started
   * the other four — and the package read was `packages()` filtered down to
   * one, so a studio with forty fetched forty before anything else could
   * begin. Every round trip from here costs between a quarter and a whole
   * second, so a chain of two is a second of nothing on screen.
   *
   * None of the four needs the package row: they are all keyed by the id in
   * the URL, which is known before any of this starts. A package that turns
   * out not to exist wastes four cheap parallel reads, which is the right
   * trade against making every real one wait.
   */
  const [pack, media, elements, catalogue, lists, front] = await Promise.all([
    onePackage(id), mediaForPackages([id]), elementsForPackages([id]),
    deliverables(), priceLists(), myStudioFront(),
  ]);
  if (!pack) notFound();
  const samples = await deliverableSamples(who.studioId, includedDeliverableIds(elements));

  return (
    <div className="q-page q-page-wide q-package-workspace">
      <Designer
        pack={pack} media={media} elements={elements} studioName={who.studioName}
        publicHref={front?.slug ? `/s/${front.slug}/${pack.id}` : null}
        catalogue={catalogue} lists={lists} productSamples={samples}
      />
    </div>
  );
}
