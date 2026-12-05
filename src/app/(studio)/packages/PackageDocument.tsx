'use client';

import Link from 'next/link';
import { useState, type ReactNode, type Ref, type RefObject } from 'react';
import { Grip, MessageSquare, Search, Type } from 'lucide-react';
import { InclusionFilmVisual, CatalogueProductVisual } from '@/components/PackageInclusion';
import { Artwork } from '@/components/ProductPreview';
import type { PackageElementDrop } from '@/components/PackageOffer';
import { createClient } from '@/lib/supabase/client';
import { addElement } from '@/weave/packages/elementActions';
import { placeToPutPackageMedia, recordPackageMedia } from '@/weave/packages/media';
import type { PackageElement } from '@/weave/packages/elements';
import { configuredFilmFormats, FILM_FORMAT_DETAILS } from '@/weave/deliverables/highlightFilm';
import { categoryLabel, DELIVERABLE_CATEGORIES, offeredSizes, saySize, sizeKey, type Deliverable,
  type DeliverableCategory, type DeliverableSample } from '@/weave/deliverables/shape';
import { useDeliverableDrag, type Point } from './useDeliverableDrag';

/**
 * What can go into a package.
 *
 * The palette adds items to the package by click or drag.
 *
 * A package points at a product in the studio catalog and says how many.
 *
 * EVERYTHING HERE IS DRAGGABLE, and was already drawn as though it were:
 * `q-pal-one` has carried `cursor: grab` since it was written, so the palette
 * has been promising a gesture it did not answer. Dropping onto the package
 * adds; a plain click still adds too, because a tool that can only be dragged
 * cannot be used by somebody who does not drag.
 */

/**
 * THE TWO THINGS A GALLERY IS MADE OF, and they need no catalogue.
 *
 * A studio used to have to invent a deliverable called "Edited image
 * softcopy" on another page before it could promise forty photographs — it
 * was being asked to define the universal. Images and films are what a
 * gallery holds, the way a page holds paragraphs, so they are here from the
 * first minute and the catalogue is for what a studio actually decided on.
 */
export type DeliveryChoice = {
  key: string;
  name: string;
  spec?: string;
  category: DeliverableCategory | null;
  search?: string;
  visual: ReactNode;
  item: PackageElementDrop;
};

const MEDIA_CHOICES: DeliveryChoice[] = [
  { key: 'picture', name: 'Digital photos', category: 'photography', search: 'image photograph photography',
    visual: <span className="q-workbench-photo-stack"><span className="q-package-inclusion-photo"><Artwork composition="coast" /></span></span>,
    item: { type: 'picture', deliverableId: null } },
  { key: 'video', name: 'Film', category: 'video', visual: <InclusionFilmVisual shape="landscape" />,
    item: { type: 'video', deliverableId: null } },
];

function catalogueChoices(product: Deliverable, samples?: DeliverableSample[]): DeliveryChoice[] {
  const formats = product.highlightFilm?.formats ?? [];
  const sample = samples?.find((one) => one.kind === 'image');
  const search = categoryLabel(product.category);
  const item = { type: 'deliverable', deliverableId: product.id } as const;
  if (formats.length > 0) {
    return formats.map((film) => ({
      key: `${product.id}:${film}`, name: product.name, category: product.category, spec: FILM_FORMAT_DETAILS[film].ratio,
      search: `${search} ${FILM_FORMAT_DETAILS[film].name}`,
      visual: <CatalogueProductVisual product={product} format={film} sample={sample} />, item: { ...item, film },
    }));
  }
  const sizes = offeredSizes(product);
  return (sizes.length > 0 ? sizes : [undefined]).map((size) => ({
    key: size ? `${product.id}:${size.widthMm}:${size.heightMm}` : product.id, name: product.name,
    spec: size ? saySize(size) ?? undefined : undefined, search, category: product.category,
    visual: <CatalogueProductVisual product={size ? { ...product, ...size } : product} sample={sample} />,
    item: { ...item, size },
  }));
}

export function matchesChoice(element: PackageElement, item: PackageElementDrop): boolean {
  if (element.mode !== 'promised' || element.type !== item.type || element.deliverableId !== item.deliverableId) return false;
  if (sizeKey(element.size) !== sizeKey(item.size)) return false;
  return item.film ? Boolean(element.filmConfiguration && configuredFilmFormats(element.filmConfiguration).includes(item.film))
    : !element.filmConfiguration;
}

/** Said on the package itself, to sell it. Nothing here is received. */
const TELLING = [
  { type: 'text', label: 'Add text', Icon: Type },
  { type: 'ask', label: 'Add question', Icon: MessageSquare },
] as const;

export function PackageDocument({
  section, packageId, catalogue, productSamples, elements, working, lifted, libraryRef, returning, overLibrary, mediaInput,
  onAdd, onPlace, onMove, onRelease, onUploading,
}: {
  section: 'presentation' | 'included';
  packageId: string;
  catalogue: Deliverable[];
  working: boolean;
  productSamples: Record<string, DeliverableSample[]>;
  elements: PackageElement[];
  lifted: DeliveryChoice | null;
  onAdd: (item: PackageElementDrop) => void;
  libraryRef: Ref<HTMLElement>;
  returning: boolean;
  overLibrary: boolean;
  mediaInput: RefObject<HTMLInputElement | null>;
  onUploading: (uploading: boolean) => void;
  onPlace: (choice: DeliveryChoice, from: Point) => void;
  onMove: (choice: DeliveryChoice, point: Point) => void;
  onRelease: (choice: DeliveryChoice | null, point: Point) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<DeliverableCategory | 'all' | null>('all');
  const picker = mediaInput;
  const bindDrag = useDeliverableDrag(onMove, onRelease);

  /**
   * A picture, in one gesture: upload it, then place it.
   *
   * There was a separate media shelf for this once, which uploaded files into
   * a holding area that had nothing to do with the package — so a studio
   * added a photograph and watched nothing appear. The upload IS the placing.
   */
  async function takePicture(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;

    setProblem(null);
    onUploading(true);
    try {
      const supabase = createClient();
      const { path, token } = await placeToPutPackageMedia({ packageId, name: file.name });
      const { error } = await supabase.storage
        .from('weave-files').uploadToSignedUrl(path, token, file);
      if (error) throw new Error('That file did not upload');

      const { mediaId } = await recordPackageMedia({
        packageId,
        storagePath: path,
        mimeType: file.type || null,
        sizeBytes: file.size ?? null,
      });

      await addElement({
        packageId,
        type: file.type.startsWith('video/') ? 'video' : 'picture',
        mediaId,
      });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'That picture did not go on');
    } finally {
      onUploading(false);
      if (picker.current) picker.current.value = '';
    }
  }

  if (section === 'presentation') return (
    <div className="q-doc">
      <h3 className="q-label">Add content</h3>
      <div className="q-package-content-tools">
        <input ref={picker} type="file" accept="image/*,video/*" className="q-sr-file"
          onChange={(event) => { void takePicture(event.target.files); }} />
        {TELLING.map((t) => (
          <button key={t.type} type="button" className="q-btn q-btn-secondary q-btn-sm q-package-next" disabled={working}
            onClick={() => onAdd({ type: t.type, deliverableId: null })} draggable={!working}
            onDragStart={(event) => {
              event.dataTransfer.setData('application/x-weave-element', JSON.stringify({ type: t.type, deliverableId: null }));
              event.dataTransfer.effectAllowed = 'copy';
            }}>
            <t.Icon size={16} aria-hidden="true" />{t.label}
          </button>
        ))}
      </div>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );

  const query = search.trim().toLowerCase();
  const library = [...MEDIA_CHOICES, ...catalogue.flatMap((product) => catalogueChoices(product, productSamples[product.id]))]
    .sort((a, b) => categoryLabel(a.category).localeCompare(categoryLabel(b.category)));
  const categories = (Object.keys(DELIVERABLE_CATEGORIES) as DeliverableCategory[])
    .filter((key) => library.some((choice) => choice.category === key));
  const filters: (DeliverableCategory | 'all' | null)[] = ['all', ...categories];
  if (library.some((choice) => choice.category === null)) filters.push(null);
  const choices = library.filter((choice) => (category === 'all' || choice.category === category) &&
    `${choice.name} ${choice.spec ?? ''} ${choice.search ?? ''}`.toLowerCase().includes(query));

  return (
    <section className="q-package-deliverable-picker" aria-labelledby="package-library-title" ref={libraryRef}
      data-returning={returning || undefined} data-over={overLibrary || undefined}>
      <div className="q-package-library-heading">
        <h3 id="package-library-title" className="q-package-workbench-title">Deliverable library</h3>
        <Link className="q-package-manage-link" href="/deliverables">Manage deliverables</Link>
      </div>
      <p className="q-package-library-guide">
        {returning ? (overLibrary ? 'Release to remove one' : 'Drop here to remove one') : 'Click to add, or drag between the library and Included.'}
      </p>
      <div className="q-package-library-tools">
        <div className="q-package-library-filters" role="group" aria-label="Deliverable category">
          {filters.map((filter) => (
            <button key={filter ?? 'uncategorized'} type="button" className="q-package-library-filter" aria-pressed={filter === category}
              onClick={() => setCategory(filter)}>{filter === 'all' ? 'All' : categoryLabel(filter)}</button>
          ))}
        </div>
        <label className="q-package-picker-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search deliverables" placeholder="Search"
            value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>
      {choices.length === 0 ? <p className="q-meta q-package-contents-empty">No matching deliverables.</p> : (
        <ul className="q-package-deliverable-options">
          {choices.map((choice) => {
            const { key, name, spec, visual, item } = choice;
            const included = elements.reduce((total, element) => total + (matchesChoice(element, item) ? element.count ?? 0 : 0), 0);
            return (
            <li key={key}>
              <button type="button" className="q-package-add-option" disabled={included >= 100_000}
                data-kind={choice.category ?? 'uncategorized'} data-lifted={lifted?.key === key || undefined}
                aria-label={`Add ${name}${spec ? ` (${spec})` : ''}`}
                {...bindDrag(choice, (event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  onPlace(choice, { x: box.x + box.width / 2, y: box.y + box.height / 3 });
                })}>
                <span className="q-package-add-visual" aria-hidden="true">
                  {visual}
                </span>
                <span className="q-package-add-grip" aria-hidden="true"><Grip size={17} /></span>
                <span className="q-package-add-caption">
                  <span className="q-package-add-label">{name}</span>
                  {included > 0 && <span className="q-package-editor-spec">×{included}</span>}
                  {spec && <span className="q-package-add-spec q-package-editor-spec">{spec}</span>}
                </span>
              </button>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
