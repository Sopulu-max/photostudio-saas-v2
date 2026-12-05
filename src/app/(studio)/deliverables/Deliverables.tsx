'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { Reveal } from '@/components/Reveal';
import { Artwork, PhysicalProduct, SamplePhoto } from '@/components/ProductPreview';
import { addDeliverable, addLibraryDeliverable } from '@/weave/deliverables/actions';
import { FILM_FORMAT_DETAILS } from '@/weave/deliverables/highlightFilm';
import { DELIVERABLE_LIBRARY, PRINTING_FAMILIES } from '@/weave/deliverables/library';
import { DELIVERABLE_CATEGORIES, categoryLabel, offeredSizes, physicalSize, saySize, sizeKey, type Deliverable, type DeliverableCategory, type DeliverableSample, type PhysicalSize } from '@/weave/deliverables/shape';

const categories = Object.keys(DELIVERABLE_CATEGORIES) as DeliverableCategory[];
const PRINT_PREVIEW_SIZE = 122;
const PRINT_PREVIEW_SPAN_MM = 508;
type LibraryTile = (typeof DELIVERABLE_LIBRARY)[number] & { sizeSelection?: PhysicalSize };
type CatalogItem = Deliverable | LibraryTile;

const libraryTiles = DELIVERABLE_LIBRARY.flatMap<LibraryTile>((item) =>
  item.suggestedSizes?.map((size) => ({ ...item, ...size, sizeSelection: size })) ?? [item],
);

function libraryTileName(item: LibraryTile) {
  if (!item.sizeSelection) return item.name;
  const size = saySize(item.sizeSelection)?.replace(/in$/, ' in');
  return `${size} · ${item.name}`;
}

function searchText(text: string) {
  return text.toLowerCase().replace(/(\d)\s*[x×]\s*(\d)/g, '$1×$2').replace(/(\d)\s+in\b/g, '$1in');
}

function printPreviewScale(items: readonly CatalogItem[]) {
  let span = PRINT_PREVIEW_SPAN_MM;
  for (const item of items) {
    if (item.kind === 'physical') {
      for (const size of offeredSizes(item)) span = Math.max(span, size.widthMm, size.heightMm);
    }
  }
  return PRINT_PREVIEW_SIZE / span;
}

function ContactSheet() {
  return (
    <span className="q-product-contact-sheet">
      {(['profile', 'coast', 'study', 'study', 'profile', 'coast'] as const).map((composition, index) => (
        <Artwork key={index} composition={composition} />
      ))}
    </span>
  );
}

function DesignProof({ album }: { album: boolean }) {
  return album ? (
    <span className="q-product-album-proof">
      <span className="q-product-proof-page"><Artwork composition="profile" /></span>
      <span className="q-product-proof-page"><Artwork composition="coast" /><Artwork composition="study" /></span>
    </span>
  ) : (
    <span className="q-product-card-proof">
      <Artwork composition="profile" />
      <span className="q-product-proof-lines" />
    </span>
  );
}

function DeliverableTile({ item, scale, sample }: { item: CatalogItem; scale: number; sample?: DeliverableSample }) {
  const formats = item.highlightFilm?.formats ?? [];
  const libraryKey = 'libraryKey' in item ? item.libraryKey : item.key;
  const ratio = formats.map((format) => FILM_FORMAT_DETAILS[format].ratio).join(' / ');
  const dimension = saySize(item);
  const sizes = offeredSizes(item);
  const presetSize = 'key' in item ? item.sizeSelection : undefined;
  const material = item.shownAs ?? (libraryKey === 'linen-album-12x12' ? 'album' : 'print');
  const slideshow = libraryKey === 'photo-slideshow';

  return (
    <>
      <span className="q-product-stage" data-category={item.category ?? 'uncategorized'}
        data-physical={item.kind === 'physical' || undefined} aria-hidden="true">
        {item.kind === 'physical' ? (
          <PhysicalProduct size={physicalSize(item)} scale={scale} material={material} sample={sample} />
        ) : formats.length > 0 ? (
          <span className="q-product-video-formats" data-paired={formats.length > 1 || undefined}>
            {formats.map((format) => (
              <span key={format} className={`q-product-video q-product-video-${format}`}
                data-slideshow={slideshow || undefined}>
                <Artwork composition={slideshow ? 'coast' : 'motion'} />
                {slideshow && <Artwork composition="study" />}
                <SamplePhoto sample={sample} />
              </span>
            ))}
          </span>
        ) : item.category === 'video' ? (
          <span className="q-product-filmstrip">
            <span className="q-product-filmstrip-frame"><Artwork composition="study" /><SamplePhoto sample={sample} /></span>
            <span className="q-product-filmstrip-frame"><Artwork composition="motion" /></span>
          </span>
        ) : libraryKey === 'digital-contact-sheet' ? (
          <span className="q-product-contact-proof">
            <ContactSheet />
            <SamplePhoto sample={sample} />
          </span>
        ) : item.category === 'photography' ? (
          <span className="q-product-photograph" data-portrait={libraryKey === 'retouched-portrait' || undefined}>
            <Artwork composition={libraryKey === 'retouched-portrait' ? 'profile' : 'study'} />
            <SamplePhoto sample={sample} />
          </span>
        ) : libraryKey === 'album-layout' || libraryKey === 'photo-card-layout' ? (
          <span className="q-product-design-proof">
            <DesignProof album={libraryKey === 'album-layout'} />
            <SamplePhoto sample={sample} />
          </span>
        ) : (
          <span className="q-del-file q-product-file"><SamplePhoto sample={sample} /></span>
        )}
      </span>
      <span className="q-product-tile-label">
        <strong className="q-product-name">{'key' in item ? libraryTileName(item) : item.name}</strong>
        {ratio && <span className="q-product-tile-spec">{ratio}</span>}
        {sizes.length > 1 ? (
          <span className="q-product-tile-spec">{sizes.length} sizes</span>
        ) : !presetSize && dimension && !item.name.startsWith(`${dimension.slice(0, -2)} `) && (
          <span className="q-product-tile-spec">{dimension}</span>
        )}
      </span>
    </>
  );
}

export function Deliverables({ deliverables, coverPhotos }: {
  deliverables: Deliverable[];
  coverPhotos: Record<string, DeliverableSample[]>;
}) {
  const [view, setView] = useState<'studio' | 'library'>('studio');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [working, start] = useTransition();

  function selectView(next: 'studio' | 'library') {
    setView(next);
    setCategory('');
    setSearch('');
    setNotice('');
    setProblem(null);
  }

  function addToStudio(name: string, add: () => Promise<{ id: string }>, showStudio = false) {
    setProblem(null);
    setNotice('');
    start(async () => {
      try {
        await add();
        if (showStudio) selectView('studio');
        setNotice(`${name} added to Studio deliverables.`);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not add the deliverable.');
      }
    });
  }

  const entries = view === 'studio' ? deliverables : libraryTiles;
  const scale = printPreviewScale(entries);
  const hasUncategorized = view === 'studio' && deliverables.some((item) => item.category === null);
  const categoryOptions = ['', ...categories, ...(hasUncategorized ? ['uncategorized'] as const : [])] as const;
  const term = searchText(search.trim());
  const filtered = entries.filter((item) => {
    if (category && (item.category ?? 'uncategorized') !== category) return false;
    const family = 'key' in item && item.category === 'printing' ? PRINTING_FAMILIES[item.family] : null;
    const searchable = [item.name, ...offeredSizes(item).map(saySize), item.description, item.unitLabel, family,
      'key' in item ? libraryTileName(item) : null].join(' ');
    return searchText(searchable).includes(term);
  });
  const studioByLibraryKey = new Map(deliverables.map((item) => [item.libraryKey, item]));

  function renderProducts(products: readonly CatalogItem[]) {
    return (
      <ul className="q-product-grid">
        {products.map((item) => {
          if ('id' in item) {
            return (
              <li key={item.id} className="q-product-tile">
                <DeliverableTile item={item} scale={scale} sample={coverPhotos[item.id]?.[0]} />
                <Link href={`/deliverables/${item.id}`} className="q-product-edit" aria-label={`Edit ${item.name}`}>
                  Edit
                </Link>
              </li>
            );
          }
          const existing = studioByLibraryKey.get(item.key);
          const sizeSelection = item.sizeSelection;
          const added = existing && (!sizeSelection || offeredSizes(existing).some((size) => sizeKey(size) === sizeKey(sizeSelection)));
          const tileName = libraryTileName(item);
          return (
            <li key={`${item.key}:${sizeKey(sizeSelection)}`}>
              <button type="button" className="q-product-tile q-product-add" disabled={working || added}
                aria-label={added ? `${tileName} added` : `Add deliverable ${tileName}`}
                onClick={() => addToStudio(tileName, () => addLibraryDeliverable(item.key, sizeSelection))}>
                <DeliverableTile item={item} scale={scale} />
                <span className="q-product-tile-action" aria-hidden="true">{added ? 'Added' : 'Add deliverable'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="q-stack q-stack-md">
      <div className="q-product-toolbar">
        <div className="q-pick" role="group" aria-label="Deliverable catalog">
          <button type="button" className={view === 'studio' ? 'q-pick-one q-pick-on' : 'q-pick-one'}
            aria-pressed={view === 'studio'} onClick={() => selectView('studio')}>
            Studio deliverables
          </button>
          <button type="button" className={view === 'library' ? 'q-pick-one q-pick-on' : 'q-pick-one'}
            aria-pressed={view === 'library'} onClick={() => selectView('library')}>
            Weave library
          </button>
        </div>
        <input className="q-input q-input-sm q-product-search" type="search" aria-label="Search deliverables" placeholder="Search deliverables"
          value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <div className="q-product-categories" role="group" aria-label="Filter by category">
        {categoryOptions.map((key) => (
          <button className="q-product-category" type="button" key={key} aria-pressed={category === key}
            onClick={() => setCategory(key)}>
            {key === '' ? 'All' : categoryLabel(key === 'uncategorized' ? null : key)}
          </button>
        ))}
      </div>

      {view === 'studio' ? (
        <button type="button" className="q-btn q-btn-primary q-btn-sm q-self-start" onClick={() => selectView('library')}>Add deliverable</button>
      ) : (
        <Reveal says="Create without a template">
          {() => (
            <form className="q-row q-row-sm" onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const name = String(form.get('name') ?? '').trim();
              addToStudio(name, () => addDeliverable({
                name,
                kind: form.get('kind') as Deliverable['kind'],
                category: (form.get('category') || null) as DeliverableCategory | null,
              }), true);
            }}>
              <input className="q-input" name="name" placeholder="Name" aria-label="Name" required autoFocus disabled={working} />
              <select className="q-input q-input-sm" name="category" aria-label="Category" defaultValue="" disabled={working}>
                <option value="">Uncategorized</option>
                {categories.map((key) => <option key={key} value={key}>{categoryLabel(key)}</option>)}
              </select>
              <select className="q-input q-input-sm" name="kind" aria-label="Delivery type" defaultValue="physical" disabled={working}>
                <option value="physical">Physical item</option>
                <option value="digital">Digital file</option>
              </select>
              <button type="submit" className="q-btn q-btn-primary q-btn-sm" disabled={working}>Add</button>
            </form>
          )}
        </Reveal>
      )}

      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      {notice && <p className="q-note" role="status">{notice}</p>}
      {filtered.length === 0 && <p className="q-empty">{entries.length ? 'No matching deliverables' : 'No deliverables'}</p>}
      {[...categories, null].map((key) => {
        const products = filtered.filter((item) => item.category === key);
        if (products.length === 0) return null;
        return (
          <section className="q-product-section" key={key ?? 'uncategorized'}>
            <h2 className="q-product-section-title">{categoryLabel(key)}</h2>
            {view === 'library' && key === 'printing' ? (
              <div className="q-product-print-families">
                {Object.entries(PRINTING_FAMILIES).map(([family, label]) => {
                  const members = products.filter((item) => 'key' in item && item.family === family);
                  if (members.length === 0) return null;
                  return (
                    <section className="q-product-print-family" data-wide={members.length === 2 || undefined}
                      data-full={members.length > 2 || undefined} key={family}>
                      <h3 className="q-product-print-family-title">{label}</h3>
                      {renderProducts(members)}
                    </section>
                  );
                })}
              </div>
            ) : renderProducts(products)}
          </section>
        );
      })}
    </div>
  );
}
