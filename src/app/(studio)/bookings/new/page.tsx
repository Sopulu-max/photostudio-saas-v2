import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { whoCouldBeOnIt } from '@/weave/crew/actions';
import { occasionSuggestions } from '@/weave/library/queries';
import { defaultBookingFormId, staffBookingForms } from '@/weave/bookings/forms';
import { bookingPackageChoices } from '@/weave/bookings/packageQueries';
import { domains } from '@/weave/domains/actions';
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
  const [catalogue, team, occasions, forms, defaultFormId, domainList] = await Promise.all([
    bookingPackageChoices(who.studioId),
    whoCouldBeOnIt(),
    occasionSuggestions(who.studioId),
    staffBookingForms(),
    defaultBookingFormId(),
    domains(),
  ]);

  return (
    <div className="q-page q-page-narrow">
      <TakeBooking
        studioName={who.studioName}
        forms={forms}
        defaultFormId={defaultFormId}
        catalogue={catalogue}
        team={team}
        occasions={occasions}
        day={day}
        today={new Date().toLocaleDateString('en-CA')}
        domainsList={domainList}
      />
    </div>
  );
}
