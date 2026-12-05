import Link from 'next/link';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { deliverableSamples, readDeliverables } from '@/weave/deliverables/queries';
import { Deliverables } from './Deliverables';

export const dynamic = 'force-dynamic';

/**
 * What this studio delivers.
 *
 * The catalogue everything downstream points at: a package includes these, a
 * price list sells these. It exists so a studio writes a thing down once
 * rather than spelling "8×10 framed" into every package it ever makes.
 */
export default async function DeliverablesPage() {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  const all = await readDeliverables(who.studioId);
  const coverPhotos = await deliverableSamples(who.studioId, all.map(({ id }) => id), 'cover-photo');

  return (
    <div className="q-page">
      <header className="q-page-header">
        <div>
          <h1 className="q-page-title">Deliverables</h1>
        </div>
        {/*
          * The door to pricing. The sidebar no longer carries a 'Products'
          * entry beside this one, so what a gallery SELLS these for is
          * reached from the things themselves.
          */}
        <Link className="q-btn q-btn-secondary" href="/store">Pricing and shopfront</Link>
      </header>

      <Deliverables deliverables={all} coverPhotos={coverPhotos} />
    </div>
  );
}
