import { defaultBookingFormId, studioBookingForms } from '@/weave/bookings/forms';
import { BookingForms } from './BookingForms';

export const dynamic = 'force-dynamic';

export default async function BookingFormsPage() {
  const [forms, defaultFormId] = await Promise.all([studioBookingForms(), defaultBookingFormId()]);
  return <BookingForms forms={forms} defaultFormId={defaultFormId} />;
}
