import { revalidatePath } from 'next/cache';

export function refreshGallery(galleryId: string, bookingId?: string | null) {
  revalidatePath('/galleries');
  revalidatePath(`/galleries/${galleryId}`);
  if (bookingId) revalidatePath(`/bookings/${bookingId}`);
}
