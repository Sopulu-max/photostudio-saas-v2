import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { readClient } from '@/weave/clients/actions';
import { EditClient } from './EditClient';

export const dynamic = 'force-dynamic';

/**
 * Changing a client.
 *
 * Its own page, like a team member's: the profile is for looking at the
 * client, and a form under their name turned it into a settings screen.
 */
export default async function EditClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');

  const { id } = await params;
  const client = await readClient(id);
  if (!client) notFound();

  return (
    <div className="q-page q-page-narrow">
      <header className="q-page-header">
        <div>
          <p className="q-eyebrow">
            <Link className="q-profile-back" href={`/clients/${client.id}`}>{client.name}</Link>
          </p>
          <h1 className="q-page-title">Change details</h1>
        </div>
      </header>

      <EditClient client={client} />
    </div>
  );
}
