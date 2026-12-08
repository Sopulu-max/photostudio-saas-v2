'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { galleryForAcceptedJob } from '@/weave/packages/accepting';
import { packageEditArgs, type BookingPackageEdit } from './packageSelection';

export async function saveBookingPackages(bookingId: string, edit: BookingPackageEdit): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in to change booking packages.');

  const { data: changed, error } = await db.rpc('save_booking_package_selection', {
    p_studio_id: who.studioId, p_actor_id: who.personId, p_booking_id: bookingId,
    ...packageEditArgs(edit),
  });
  if (error) {
    if (error.code === 'P0001') throw new Error(error.message);
    console.error('Could not save booking packages:', error.code);
    throw new Error('Could not save booking packages.');
  }

  if (changed && edit.packages.length > 0) {
    try {
      const { data: booking } = await db.from('bookings').select('client:people(name)')
        .eq('studio_id', who.studioId).eq('client.studio_id', who.studioId).eq('id', bookingId)
        .not('accepted_at', 'is', null).maybeSingle().throwOnError();
      if (booking) {
        const client = booking.client as unknown as { name: string } | null;
        await galleryForAcceptedJob({ studioId: who.studioId, bookingId, clientName: client?.name ?? null, actorId: who.personId });
      }
    } catch (failure) {
      console.error('Booking packages saved, but initial gallery could not be created:', failure);
    }
  }
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath('/bookings/requests');
  revalidatePath('/galleries');
  revalidatePath('/dashboard');
}
