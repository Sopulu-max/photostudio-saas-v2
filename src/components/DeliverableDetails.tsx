import type { ReactNode } from 'react';
import { DELIVERABLE_CATEGORIES, saySize, type Deliverable, type DeliverableSample } from '@/weave/deliverables/shape';
import { configuredFilmFormats, type SavedFilmConfiguration } from '@/weave/deliverables/highlightFilm';
import { FilmStructure } from './FilmStructure';

type Details = Pick<Deliverable, 'name' | 'kind' | 'category' | 'description' | 'unitLabel' | 'widthMm' | 'heightMm' | 'highlightFilm'>;

export function DeliverableDetails({ product, quantity, samples = [], filmConfiguration, visual }: {
  product: Details; quantity?: number; samples?: DeliverableSample[]; filmConfiguration?: SavedFilmConfiguration | null;
  visual?: ReactNode;
}) {
  const size = saySize(product);
  const offering = filmConfiguration === undefined ? product.highlightFilm : null;
  const runtime = filmConfiguration?.runtime ?? offering?.runtime ?? null;
  const sample = samples.find(({ kind }) => kind === 'video') ?? samples[0];
  const formats = filmConfiguration ? configuredFilmFormats(filmConfiguration) : offering?.formats ?? [];
  const visibleFormats = offering ? formats.slice(0, 1) : formats;
  return (
    <div className="q-stack q-stack-xs">
      <div className="q-row q-row-between q-row-sm">
        {visual}
        <strong className="q-product-name">{product.name}</strong>
        {quantity !== undefined && <span className="q-num">{quantity} included</span>}
      </div>
      {visibleFormats.map((format) => (
        <FilmStructure key={format} compact runtime={runtime} format={format} sample={sample} />
      ))}
      {filmConfiguration && 'usb' in filmConfiguration && filmConfiguration.usb && <p className="q-meta">USB drive included</p>}
      <p className="q-meta">
        {[product.category && DELIVERABLE_CATEGORIES[product.category],
          product.kind === 'digital' ? 'Digital file' : 'Physical item', size].filter(Boolean).join(' · ')}
      </p>
      {product.description && <p className="q-product-description">{product.description}</p>}
      {product.unitLabel && (
        <dl className="q-product-unit">
          <dt>Unit</dt>
          <dd>{product.unitLabel}</dd>
        </dl>
      )}
      {samples.length > 0 && (
        <div className="q-product-samples">
          {samples.map((sample) => <DeliverableSampleView key={sample.id} sample={sample} name={product.name} />)}
        </div>
      )}
    </div>
  );
}

export function DeliverableSampleView({ sample, name }: { sample: DeliverableSample; name: string }) {
  return sample.kind === 'video'
    ? <video className="q-product-sample" src={sample.url} aria-label={`${name} sample`}
        controls playsInline preload="metadata" />
    /* eslint-disable-next-line @next/next/no-img-element */
    : <img className="q-product-sample" src={sample.url} alt={`${name} sample`} loading="lazy" />;
}
