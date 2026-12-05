import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export function PackageReview({ name, price, cover, deliverables, automatic, published, publicHref, onEdit }: {
  name: string;
  price: string;
  cover: boolean;
  deliverables: string;
  automatic: boolean;
  published: boolean;
  publicHref: string | null;
  onEdit: (stage: 'presentation' | 'included' | 'fulfillment') => void;
}) {
  return (
    <section className="q-package-review" aria-labelledby="package-review-title">
      <h2 id="package-review-title" className="q-package-work-title">Review package</h2>
      <dl className="q-package-review-details">
        <div>
          <dt>Presentation</dt>
          <dd><strong>{name}</strong><span>{cover ? 'Cover added' : 'No cover'}</span></dd>
          <dd><button type="button" className="q-btn q-btn-ghost q-btn-xs" onClick={() => onEdit('presentation')}>Edit presentation</button></dd>
        </div>
        <div>
          <dt>What’s included</dt>
          <dd><strong>{price}</strong><span>{deliverables}</span></dd>
          <dd><button type="button" className="q-btn q-btn-ghost q-btn-xs" onClick={() => onEdit('included')}>Edit deliverables</button></dd>
        </div>
        <div>
          <dt>Fulfillment</dt>
          <dd><strong>{automatic ? 'Gallery on acceptance' : 'Manual gallery creation'}</strong></dd>
          <dd><button type="button" className="q-btn q-btn-ghost q-btn-xs" onClick={() => onEdit('fulfillment')}>Edit fulfillment</button></dd>
        </div>
      </dl>
      {published && publicHref && (
        <Link href={publicHref} className="q-btn q-btn-secondary q-self-start q-package-next">
          View published package <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
