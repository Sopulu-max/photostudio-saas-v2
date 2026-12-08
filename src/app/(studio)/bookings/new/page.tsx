import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { whoCouldBeOnIt } from '@/weave/crew/actions';
import { occasionSuggestions, roleSuggestions } from '@/weave/library/queries';
import { defaultBookingFormId, staffBookingForms } from '@/weave/bookings/forms';
import { bookingPackageChoices } from '@/weave/bookings/packageQueries';
import { TakeBooking } from './TakeBooking';

export const dynamic = 'force-dynamic';

export default async function NewBookingPage({
  searchParams,
}: {
  /* A day already chosen on the calendar. */
  searchParams: Promise<{ on?: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { on } = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(on ?? '') ? on! : '';
  const [catalogue, team, occasions, roles, forms, defaultFormId] = await Promise.all([
    bookingPackageChoices(who.studioId),
    whoCouldBeOnIt(),
    occasionSuggestions(who.studioId),
    roleSuggestions(who.studioId),
    staffBookingForms(),
    defaultBookingFormId(),
  ]);

  return (
    <div className="q-page q-page-narrow">
      <TakeBooking
        forms={forms}
        defaultFormId={defaultFormId}
        catalogue={catalogue}
        team={team}
        occasions={occasions}
        roles={roles}
        day={day}
        today={new Date().toLocaleDateString('en-CA')}
      />
    </div>
  );
}
