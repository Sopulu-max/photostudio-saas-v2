import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { packages } from '@/weave/packages/actions';
import { elementsOf, catalogueOf } from '@/weave/packages/promised';
import { promisesOf, sayPromises, type PackageElement } from '@/weave/packages/elements';
import { whoCouldBeOnIt } from '@/weave/crew/actions';
import { occasionSuggestions, roleSuggestions } from '@/weave/library/queries';
import { TakeBooking } from './TakeBooking';

export const dynamic = 'force-dynamic';

/**
 * Taking a booking, on a page of its own.
 *
 * A static segment, so it is matched before `/bookings/[id]` and no booking
 * can ever be reached at this address.
 *
 * The picker receives each package's name, price and deliverables summary.
 * Deliverables are counted from the elements on the server.
 */
export default async function NewBookingPage({
  searchParams,
}: {
  /* `?on=2026-12-13`, carried from a day pressed on the calendar. */
  searchParams: Promise<{ on?: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { on } = await searchParams;
  /* Validated rather than trusted: it arrives in a URL anybody can type. */
  const day = /^\d{4}-\d{2}-\d{2}$/.test(on ?? '') ? on! : '';

  const [packs, deliverables, team, occasions, roles] = await Promise.all([
    packages(),
    catalogueOf(who.studioId),
    whoCouldBeOnIt(),
    occasionSuggestions(who.studioId),
    roleSuggestions(who.studioId),
  ]);
  const elements = await elementsOf(who.studioId, packs.map((pack) => pack.id));
  const elementsByPackage = new Map<string, PackageElement[]>();
  for (const element of elements) {
    const group = elementsByPackage.get(element.packageId);
    if (group) group.push(element);
    else elementsByPackage.set(element.packageId, [element]);
  }
  const catalogue = packs.map(({ id, name, price, currency }) => ({
    id, name, price, currency,
    promise: sayPromises(promisesOf(elementsByPackage.get(id) ?? [], deliverables)),
  }));

  return (
    <div className="q-page q-page-narrow">
      <header className="q-page-header">
        <div>
          <h1 className="q-page-title">New booking</h1>
        </div>
      </header>

      <TakeBooking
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
