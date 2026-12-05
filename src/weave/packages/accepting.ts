import 'server-only';

import { weave as db } from '@/weave/db';
import { designFrom, seedFromPackage, writeSections } from '@/weave/galleries/seeding';

/**
 * Open an initial gallery when the booked packages call for one. Both accepted
 * requests and studio-created bookings use this path. The gallery stores a
 * copy of its starting design and the promised image count.
 */
export async function galleryForAcceptedJob(input: {
  studioId: string;
  bookingId: string;
  /** For the gallery's name. A client's own name is what they will recognise. */
  clientName: string | null;
  actorId: string | null;
}): Promise<{ galleryId: string | null }> {
  /*
   * Never a second one. Acceptance can be reached twice — a studio reopening
   * a request, a retry after a failure — and a booking with two empty galleries
   * is worse than one.
   */
  const { count } = await db.from('galleries')
    .select('id', { count: 'exact', head: true })
    .eq('studio_id', input.studioId).eq('booking_id', input.bookingId);
  if ((count ?? 0) > 0) return { galleryId: null };

  // The first package with automatic delivery supplies the design. Each
  // eligible package contributes its promised image slots and booked quantity.
  const { data } = await db.rpc('booking_gallery_plan', {
    p_studio_id: input.studioId, p_booking_id: input.bookingId,
  }).single().throwOnError();
  const plan = data as { create_gallery: boolean; package_id: string | null; pictures_promised: number | null };
  if (!plan.create_gallery) return { galleryId: null };
  const { package_id: packageId, pictures_promised: promised } = plan;

  /*
   * A package deleted between the booking and the acceptance is not worth
   * refusing an acceptance over. Null means the gallery is born plain, which
   * is what it did before any of this existed.
   */
  const seed = await seedFromPackage(input.studioId, packageId);

  const { data: gallery, error } = await db.from('galleries').insert({
    studio_id: input.studioId,
    booking_id: input.bookingId,
    name: input.clientName ? `${input.clientName}'s pictures` : 'Their pictures',
    pictures_promised: promised,
    ...designFrom(seed),
  }).select('id').single();

  if (error || !gallery) {
    /*
     * Not fatal. The booking is the thing that was agreed; the gallery is a
     * convenience created alongside it, and a studio can still make one by
     * hand. Failing the acceptance over this would lose the agreement.
     */
    console.error('Could not open a gallery for the accepted booking:', error);
    return { galleryId: null };
  }

  /*
   * Sections, which this path never wrote. A gallery with none cannot be
   * filled — `fillGallery` takes a section to put the pictures in — so until
   * now the gallery a package produced had to be repaired by hand before it
   * could hold anything.
   */
  await writeSections({ studioId: input.studioId, galleryId: gallery.id });

  await db.from('events').insert({
    studio_id: input.studioId,
    subject_type: 'gallery',
    subject_id: gallery.id,
    action: 'opened_on_acceptance',
    actor_id: input.actorId,
    payload: { booking: input.bookingId, promised, package: packageId },
  });

  return { galleryId: gallery.id };
}
