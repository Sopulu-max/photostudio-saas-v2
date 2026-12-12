import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { studioAtSlug } from '@/weave/bookings/requests';
import { packagesOffered } from '@/weave/packages/actions';
import { mediaOnOffer } from '@/weave/packages/media';
import { catalogueOf, elementsOf } from '@/weave/packages/promised';
import { BookingForm } from './BookingForm';
import { PackageCards } from './PackageCards';
import Link from 'next/link';
import { publicStoreForSlug } from '@/weave/store/actions';

export const dynamic = 'force-dynamic';

/**
 * A studio's own address, where somebody who has never met them can ask.
 *
 * The studio's name is the title of the page and Weave is nowhere on it. This
 * is the first page a stranger sees of a studio, and it should read as that
 * studio's, not as a platform's booking widget with a logo on top.
 *
 * `/s/<slug>` today, a subdomain later; the slug is the same identifier either
 * way, so the address can move without anything here changing.
 */
export async function generateMetadata({ params }: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const studio = await studioAtSlug(slug);
  return {
    title: studio ? studio.name : 'Not found',
    description: studio ? `Request a booking with ${studio.name}.` : undefined,
  };
}

export default async function StudioFrontPage({ params }: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const studio = await studioAtSlug(slug);
  if (!studio) notFound();

  // Only what the studio has actually chosen to offer.
  const [offered, printStore] = await Promise.all([packagesOffered(slug), publicStoreForSlug(slug)]);
  /* Scoped by the studio we just resolved, because nobody is signed in here. */
  const packageIds = offered.map((p) => p.id);
  const [media, elements, catalogue] = await Promise.all([
    mediaOnOffer(studio.studioId, packageIds),
    elementsOf(studio.studioId, packageIds),
    packageIds.length > 0 ? catalogueOf(studio.studioId) : [],
  ]);

  return (
    <main className="q-auth">
      <div className="q-auth-card q-auth-card-front">
        <header className="q-front-masthead">
          <span className="q-auth-mark">{studio.name}</span>
          {printStore && <Link href={`/s/${studio.slug}/store`} className="q-btn q-btn-secondary q-btn-sm">Print Store</Link>}
        </header>
        {/*
          * The work first. A studio's page should open with what they make,
          * not with a form; the form is how somebody responds to the work.
          */}
        {offered.length > 0 && (
          <>
            <h1 className="q-auth-title">What {studio.name} offers</h1>
            <PackageCards slug={studio.slug} packages={offered} media={media} elements={elements} catalogue={catalogue} />
            <h2 className="q-section-title q-front-ask">Or ask about something else</h2>
          </>
        )}
        {offered.length === 0 && (
          <>
            <h1 className="q-auth-title">Request a booking</h1>
            <p className="q-auth-says">
              Describe what you need and they will respond.
            </p>
          </>
        )}
        <BookingForm
          slug={studio.slug} studioName={studio.name}
          packages={offered} media={media}
        />
      </div>
    </main>
  );
}
