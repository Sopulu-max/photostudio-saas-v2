import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { clients } from '@/weave/clients/actions';
import { duplicatesOf, sayClients, sayDuplicates } from '@/weave/clients/shape';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { ClientsRegister } from './ClientsRegister';

export const dynamic = 'force-dynamic';

/**
 * The clients.
 *
 * `weave.people` holds everybody a studio knows; this is the half it serves,
 * and `/team` is the half it employs. Neither is a table of its own — what
 * somebody is here is derived from the edges pointing at them, and a booking
 * is the edge that makes a client.
 *
 * Nothing on this page is stored. The count of bookings, the next shoot, the
 * last one, what has been spent: every line is a second reading of something
 * the system already records elsewhere, read here as a register — by
 * standing, as a table, and as a board.
 */
export default async function ClientsPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const everyone = await clients();
  const faces = await avatarUrls(who.studioId, everyone.map((client) => client.avatarPath));
  const faceByClient = Object.fromEntries(
    everyone.map((client) => [
      client.id,
      client.avatarPath ? faces.get(client.avatarPath) ?? null : null,
    ]),
  );
  const said = sayDuplicates(duplicatesOf(everyone));

  return (
    <div className="q-page q-clients-index">
      <header className="q-page-header q-clients-heading">
        <div>
          <h1 className="q-page-title">Clients</h1>
          <p className="q-page-subtitle">{sayClients(everyone)}</p>
        </div>
      </header>

      {/*
        * Duplicates, said out loud. Every public enquiry writes a new person
        * on purpose — matching a typed email would hand a stranger somebody
        * else's history — and the merge that was meant to answer for that does
        * not exist yet. A studio should hear it from the page rather than work
        * it out from a list with the same name in it three times.
        */}
      {said && <p className="q-clash">{said}</p>}

      <ClientsRegister clients={everyone} faces={faceByClient} />
    </div>
  );
}
