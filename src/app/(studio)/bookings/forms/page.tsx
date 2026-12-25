import { defaultBookingFormId, studioBookingForms } from '@/weave/bookings/forms';
import { whoIsAsking } from '@/weave/studio';
import { BookingForms } from './BookingForms';

export const dynamic = 'force-dynamic';

export default async function BookingFormsPage() {
  const [forms, defaultFormId, who] = await Promise.all([studioBookingForms(), defaultBookingFormId(), whoIsAsking()]);
  return <BookingForms forms={forms} defaultFormId={defaultFormId} studioName={who?.studioName ?? ''} />;
}
