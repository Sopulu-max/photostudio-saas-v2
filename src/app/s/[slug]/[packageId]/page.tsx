import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { studioAtSlug } from '@/weave/bookings/requests';
import { packagesOffered } from '@/weave/packages/actions';
import { mediaOnOffer } from '@/weave/packages/media';
import { catalogueOf, elementsOf } from '@/weave/packages/promised';
import { BookingForm } from '../BookingForm';
import { PackageOffer } from '@/components/PackageOffer';

/**
 * One package, the size it deserves.
 *
 * A client who presses a photograph expects to arrive somewhere, and what
 * they arrive at is the work: the cover large, then everything else the
 * studio chose to show, then what is included, then the way to ask for it.
 *
 * IT IS THE PACKAGE ITSELF, the same component the studio built it with. This
 * page used to draw its own version — a hero, a sentence of terms, the about
 * line, a grid of promised squares, a reel — which is a second rendering of
 * one thing, and it had drifted: a `text` element laid onto a package by the
 * studio was never drawn here at all. The studio watched it appear on the
 * designer and the client never saw it.
 *
 * The package is fixed here rather than chosen — they have already chosen by
 * being on this page, and asking again would be the software forgetting what
 * the client just did.
 */
export const dynamic = 'force-dynamic';

async function read(slug: string, packageId: string) {
  const studio = await studioAtSlug(slug);
  if (!studio) return null;

  /* Published only, by the same reader the storefront uses: a package being
   * worked on is not an offer, and a link to one must not become a side door
   * around that. */
  const offered = await packagesOffered(slug);
  const pack = offered.find((p) => p.id === packageId);
  if (!pack) return null;

  const [media, elements, catalogue] = await Promise.all([
    mediaOnOffer(studio.studioId, [pack.id]),
    elementsOf(studio.studioId, [pack.id]),
    catalogueOf(studio.studioId),
  ]);
  return { studio, pack, media, elements, catalogue };
}

export async function generateMetadata({ params }: {
  params: Promise<{ slug: string; packageId: string }>;
}): Promise<Metadata> {
  const { slug, packageId } = await params;
  const found = await read(slug, packageId);
  if (!found) return { title: 'Not found' };
  return {
    title: `${found.pack.name} — ${found.studio.name}`,
    description: found.pack.about ?? `Request ${found.pack.name} with ${found.studio.name}.`,
  };
}

export default async function PackagePage({ params }: {
  params: Promise<{ slug: string; packageId: string }>;
}) {
  const { slug, packageId } = await params;
  const found = await read(slug, packageId);
  if (!found) notFound();
  const { studio, pack, media, elements, catalogue } = found;

  return (
    <main className="q-auth">
      <div className="q-auth-card q-auth-card-front">
        <Link href={`/s/${slug}`} className="q-auth-mark q-back">{studio.name}</Link>

        {/*
          * The package, exactly as the studio laid it out. The empty squares
          * are the gallery before anything is in it: the client buys this
          * shape, and the same shape arrives full.
          */}
        <PackageOffer
          audience="client"
          name={pack.name}
          about={pack.about ?? ''}
          price={pack.price === null ? '' : String(pack.price / 100)}
          currency={pack.currency}
          elements={elements}
          media={media}
          catalogue={catalogue}
        />

        {/*
          * Off the offer, not on it. The package is a card now — it is the
          * gallery — so the way to ask for it needs its own air, or the two
          * run together and the form reads as part of the product.
          */}
        <h2 className="q-section-title q-front-ask">Request this package</h2>
        <BookingForm
          slug={studio.slug} studioName={studio.name}
          packages={[]} media={[]} fixedPackageId={pack.id}
        />
      </div>
    </main>
  );
}
