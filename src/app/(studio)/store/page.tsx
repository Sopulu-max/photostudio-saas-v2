import { redirect } from 'next/navigation';
import Link from 'next/link';
import { whoIsAsking } from '@/weave/studio';
import { priceLists } from '@/weave/store/actions';
import { readDeliverables } from '@/weave/deliverables/queries';
import { roomScenes } from '@/weave/store/scenes';
import { sayShopfront, theShopfront } from '@/weave/store/front';
import { myStudioFront } from '@/weave/bookings/requests';
import { domains, productDomainIds } from '@/weave/domains/actions';
import { Shopfront } from './Shopfront';
import { PriceLists } from './PriceLists';
import { RoomScenes } from './RoomScenes';

export const dynamic = 'force-dynamic';

/**
 * What you sell — led by the shop, not by the tables behind it.
 *
 * This page used to open with "1 price list", which is a count of a database
 * table and tells a studio nothing. Worse, a studio could fill in every table
 * on it and still be selling nothing, because what makes a picture buyable is
 * a gallery pointing at a price list and that lived on another screen. A page
 * about selling has to answer whether you are selling.
 *
 * So it opens with the shop as a client meets it — their own picture, in
 * their own room, at the sizes they offer — and then with what is in it.
 */
export default async function StorePage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const [lists, scenes, front, products, studio, domainList, domainLinks] = await Promise.all([
    priceLists(), roomScenes(), theShopfront(), readDeliverables(who.studioId), myStudioFront(),
    domains(), productDomainIds(),
  ]);

  const things = lists.reduce((n, list) => n + list.products.length, 0);
  const physicalDeliverables = products.filter((product) => product.kind === 'physical').length;
  const said = await sayShopfront(front, scenes.length, things);

  return (
    <div className="q-page q-print-store-workspace">
      <header className="q-page-header">
        <div>
          <h1 className="q-page-title">Print Store</h1>
          <p className="q-page-subtitle">{said}</p>
        </div>
        <div className="q-row q-row-sm">
          {lists.some((list) => list.isDefault) && studio && <Link href={`/s/${studio.slug}/store`} className="q-btn q-btn-secondary q-btn-sm">Open public store</Link>}
          <Link href="/orders" className="q-btn q-btn-secondary q-btn-sm">View orders</Link>
        </div>
      </header>

      <div className="q-stack q-stack-lg">
        <section className="q-stack q-stack-sm" aria-labelledby="store-price-lists-heading">
          <h2 className="q-section-title" id="store-price-lists-heading">Price lists</h2>
          {things === 0 && (
            <div className="q-store-setup">
              <div>
                <p className="q-store-setup-title">
                  {physicalDeliverables === 0 ? 'Start with a print deliverable' : 'Set a price for a print'}
                </p>
                <p className="q-meta">
                  {physicalDeliverables === 0
                    ? 'Define a print, framed print, or canvas in Deliverables. Add it to a price list here to make it available in galleries.'
                    : 'Choose a physical deliverable below and set its price. Room previews use its dimensions and a photograph of your own space.'}
                </p>
              </div>
              {physicalDeliverables === 0 && (
                <Link className="q-btn q-btn-secondary q-btn-sm" href="/deliverables">Open Deliverables</Link>
              )}
            </div>
          )}
          <PriceLists
            lists={lists} catalogue={products}
            domainsList={domainList} productDomainIds={domainLinks}
          />
        </section>
        {things > 0 && (
          <Shopfront
            scenes={scenes}
            lists={lists}
            pictureUrl={front.samplePictureUrl}
            galleryName={front.sampleGalleryName}
          />
        )}
        <RoomScenes scenes={scenes} />
      </div>
    </div>
  );
}
