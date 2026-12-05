import type { HTMLAttributes, ReactNode } from 'react';
import { ArrowDown, CalendarClock, File, Grip, PackageOpen, Play } from 'lucide-react';
import { configuredFilmFormats, FILM_FORMAT_DETAILS, filmRuntime, type FilmFormat, type SavedFilmConfiguration } from '@/weave/deliverables/highlightFilm';
import { physicalSize, saySize, type Deliverable, type DeliverableSample } from '@/weave/deliverables/shape';
import { promisesOf, type PackageElement } from '@/weave/packages/elements';
import { DeliverableSampleView } from './DeliverableDetails';
import { Artwork, PhysicalProduct, SamplePhoto } from './ProductPreview';

export type InclusionTools = {
  quantity?: ReactNode;
  details?: ReactNode;
  remove: ReactNode;
  drag?: HTMLAttributes<HTMLElement>;
  lifted: boolean;
};
type RenderInclusionTools = (elementId: string, label: string, visual: ReactNode) => InclusionTools | undefined;
export type InclusionEditor = {
  dragging: boolean;
  over: boolean;
  controls: ReactNode;
  tools: RenderInclusionTools;
};

function PackageInclusion({ id, elementId, name, quantity, visual, specification, description, samples = [],
  toolLabel = name, renderTools }: {
  id?: string;
  elementId: string;
  name: string;
  quantity: number;
  visual: ReactNode;
  specification?: string;
  description?: string | null;
  samples?: DeliverableSample[];
  toolLabel?: string;
  renderTools?: RenderInclusionTools;
}) {
  const tools = renderTools?.(elementId, toolLabel, visual);
  return (
    <li id={id} className="q-package-inclusion" data-package-element={elementId}>
      <div className="q-package-inclusion-artwork">
        <span className="q-package-inclusion-preview" aria-hidden="true" data-draggable={Boolean(tools?.drag) || undefined}
          data-lifted={tools?.lifted || undefined} {...tools?.drag}>
          {visual}
          {tools?.drag && <span className="q-package-add-grip"><Grip size={17} /></span>}
        </span>
        {tools?.remove}
      </div>
      <div className="q-package-inclusion-body">
        <div className="q-package-inclusion-heading">
          <strong className="q-product-name">{name}</strong>
          {tools?.quantity ?? <span className="q-num q-package-inclusion-quantity">{quantity} included</span>}
        </div>
        {specification && <p className="q-package-inclusion-spec">{specification}</p>}
        {description && <p className="q-product-description">{description}</p>}
        {tools?.details}
        {samples.length > 0 && (
          <details className="q-package-inclusion-samples">
            <summary>{samples.length === 1 ? 'View sample' : 'View samples'}</summary>
            <div className="q-product-samples">
              {samples.map((sample) => <DeliverableSampleView key={sample.id} name={name} sample={sample} />)}
            </div>
          </details>
        )}
      </div>
    </li>
  );
}

export function InclusionFilmVisual({ shape, sample }: { shape: 'vertical' | 'landscape'; sample?: DeliverableSample }) {
  return (
    <span className="q-package-inclusion-film" data-shape={shape}>
      <Artwork composition="motion" />
      <SamplePhoto sample={sample} />
      <Play className="q-package-inclusion-play" size={14} />
    </span>
  );
}

export function CatalogueProductVisual({ product, format, sample }: {
  product: Deliverable;
  format?: FilmFormat;
  sample?: DeliverableSample;
}) {
  if (format || (product.kind === 'digital' && product.category === 'video')) {
    return <InclusionFilmVisual shape={format ?? 'landscape'} sample={sample} />;
  }
  if (product.kind === 'physical') {
    const size = physicalSize(product);
    return <PhysicalProduct size={size} scale={size ? 48 / Math.max(size.widthMm, size.heightMm) : 1}
      material={product.shownAs ?? (product.libraryKey === 'linen-album-12x12' ? 'album' : 'print')} sample={sample} />;
  }
  const isPhoto = product.category === 'photography' && product.libraryKey !== 'digital-contact-sheet';
  if (isPhoto || sample) {
    return (
      <span className="q-package-inclusion-photo">
        <Artwork composition={product.libraryKey === 'retouched-portrait' ? 'profile' : 'study'} />
        <SamplePhoto sample={sample} />
      </span>
    );
  }
  return <File size={23} strokeWidth={1.4} />;
}

function CatalogueInclusion({ id, elementId, product, quantity, configuration, samples = [], renderTools }: {
  id: string;
  elementId: string;
  product: Deliverable;
  quantity: number;
  configuration?: SavedFilmConfiguration;
  samples?: DeliverableSample[];
  renderTools?: RenderInclusionTools;
}) {
  const formats = configuration ? configuredFilmFormats(configuration) : [];
  const sample = samples.find(({ kind }) => kind === 'image');
  const format = formats.length > 0
    ? `MP4 · ${formats.map((option) => FILM_FORMAT_DETAILS[option].ratio).join(' / ')}`
    : null;
  const usb = configuration && 'usb' in configuration && configuration.usb ? 'USB drive included' : null;
  const size = saySize(product);
  const specification = [format, filmRuntime(configuration?.runtime ?? null), size, usb].filter(Boolean).join(' · ');
  const variants = [...formats.map((option) => FILM_FORMAT_DETAILS[option].ratio), size].filter(Boolean).join(' · ');

  return (
    <PackageInclusion id={id} elementId={elementId} name={product.name} quantity={quantity}
      visual={<CatalogueProductVisual product={product} format={formats[0]} sample={sample} />}
      specification={specification} description={product.description} samples={samples}
      renderTools={renderTools} toolLabel={variants ? `${product.name} (${variants})` : product.name} />
  );
}

export function PackageInclusions({ elements, catalogue, productSamples = {}, editor, page, empty }: {
  elements: PackageElement[];
  catalogue: Deliverable[];
  productSamples?: Record<string, DeliverableSample[]>;
  editor?: InclusionEditor;
  page: boolean;
  empty?: ReactNode;
}) {
  const { things } = promisesOf(elements, catalogue);
  const byId = new Map(catalogue.map((product) => [product.id, product]));
  const sessions = elements.filter((element) => element.type === 'session');
  const media = elements.filter((element) => element.mode === 'promised' && (element.count ?? 0) > 0
    && (element.type === 'picture' || element.type === 'video'));
  const hasItems = media.length > 0 || things.length > 0 || sessions.length > 0;
  if (!hasItems && !editor) return empty ?? null;

  const list = hasItems && (
    <ul className="q-package-inclusions">
      {media.map((element) => {
        const isFilm = element.type === 'video';
        const label = isFilm ? 'Film' : 'Digital photos';
        return (
          <PackageInclusion key={element.id} elementId={element.id} name={label} quantity={element.count ?? 0}
            renderTools={editor?.tools}
            visual={isFilm ? <InclusionFilmVisual shape="landscape" /> : page
              ? <span className="q-workbench-photo-stack"><span className="q-package-inclusion-photo"><Artwork composition="coast" /></span></span>
              : <span className="q-package-inclusion-photo"><Artwork composition="coast" /></span>} />
        );
      })}
      {things.map((thing) => {
        const product = byId.get(thing.deliverableId);
        if (!product) return null;
        return (
          <CatalogueInclusion key={thing.elementId} elementId={thing.elementId}
            id={thing.filmConfiguration || thing.size ? `deliverable-${thing.elementId}` : `deliverable-${thing.deliverableId}`}
            product={thing.size ? { ...product, ...thing.size } : product} quantity={thing.count}
            configuration={thing.filmConfiguration} samples={productSamples[product.id]}
            renderTools={editor?.tools} />
        );
      })}
      {sessions.map((element) => {
        const label = element.detail?.trim() || 'Session';
        return (
          <PackageInclusion key={element.id} elementId={element.id} name={label} quantity={element.count ?? 0}
            renderTools={editor?.tools}
            visual={<CalendarClock size={23} strokeWidth={1.4} />} />
        );
      })}
    </ul>
  );

  if (!page) return list;
  return (
    <section id="package-page-included" className="q-o-inclusions" aria-labelledby="package-page-included-title"
      data-receiving={editor?.dragging || undefined} data-over={editor?.over || undefined}>
      <div className="q-o-inclusions-heading">
        <h2 id="package-page-included-title" className="q-o-client-included">Included</h2>
        {editor && <div className="q-o-inclusions-tools">
          {editor.dragging ? <span className="q-o-inclusions-cue" aria-hidden="true">
            <ArrowDown size={14} />{editor.over ? 'Release to add' : 'Drop into package'}
          </span> : editor.controls}
        </div>}
      </div>
      {hasItems ? list : <div className="q-o-inclusions-empty">
        <PackageOpen size={32} strokeWidth={1.2} aria-hidden="true" />
        <span>Drop deliverables here</span>
      </div>}
    </section>
  );
}
