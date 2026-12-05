import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { deliverableSamples, readDeliverables } from '@/weave/deliverables/queries';
import { DeliverableEditor } from './DeliverableEditor';

export const dynamic = 'force-dynamic';

export default async function DeliverablePage({ params }: { params: Promise<{ id: string }> }) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  const { id } = await params;
  const [products, samples] = await Promise.all([
    readDeliverables(who.studioId, [id]),
    deliverableSamples(who.studioId, [id]),
  ]);
  const product = products[0];
  if (!product) notFound();

  return (
    <div className="q-page">
      <header className="q-page-header">
        <div>
          <Link className="q-auth-link" href="/deliverables">Deliverables</Link>
          <h1 className="q-page-title">{product.name}</h1>
        </div>
      </header>
      <DeliverableEditor key={id} product={product} samples={samples[id] ?? []} />
    </div>
  );
}
