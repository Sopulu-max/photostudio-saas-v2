'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, ArrowUpRight, ImagePlus, LayoutTemplate, PackageOpen, Images, ListChecks, X } from 'lucide-react';
import { amendPackage, setPackageOffered } from '@/weave/packages/actions';
import {
  addElement, amendElement, removeElements, removeOneElement,
} from '@/weave/packages/elementActions';
import { isPublished, type Package } from '@/weave/packages/shape';
import type { PackageMedia as Media } from '@/weave/packages/media';
import { freshElement, promisesOf, sayPromises, type ElementType, type PackageElement } from '@/weave/packages/elements';
import { offeredSizes, sizeKey, type Deliverable, type DeliverableSample } from '@/weave/deliverables/shape';
import { configureFilm, filmConfigurationKey } from '@/weave/deliverables/highlightFilm';
import type { GalleryDesign } from '@/weave/galleries/shape';
import { money, type PriceList } from '@/weave/store/shape';
import { PackageDocument, type DeliveryChoice } from '../../PackageDocument';
import { useDeliverableDrag, type Point } from '../../useDeliverableDrag';
import { GalleryPreview, GallerySettings, type PreviewView } from './GalleryDesign';
import { elementUpdate, PackageElementControls, type ElementDraft } from './PackageElementControls';
import { InclusionQuantity, InclusionTerm } from './PackageInclusionControls';
import { CustomerPackagePage } from '@/app/s/[slug]/[packageId]/CustomerPackagePage';
import type { PackageElementDrop } from '@/components/PackageOffer';
import type { InclusionTools } from '@/components/PackageInclusion';
import { usePackageEdits } from './usePackageEdits';
import { PackageReview } from './PackageReview';

const SECTIONS = [
  ['presentation', 'Presentation', LayoutTemplate],
  ['included', 'What’s included', PackageOpen],
  ['fulfillment', 'Fulfillment', Images],
  ['review', 'Review', ListChecks],
] as const;
type Stage = (typeof SECTIONS)[number][0];
const PRICE_FORMAT = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 });
type Lifted = {
  visual: ReactNode;
} & ({ direction: 'in'; choice: DeliveryChoice } | { direction: 'out'; elementId: string; label: string });

/**
 * The package designer, in two halves.
 *
 * CONTROLS LEFT, THE CLIENT'S PAGE RIGHT, and the elements held HERE rather
 * than read separately by each side. When the two halves each took their own
 * copy from the server, adding something on the left could not show on the
 * right until a round trip finished — about five seconds on a dev server,
 * with nothing on screen in between. The press looked ignored, so the whole
 * thing read as broken when it was only slow.
 *
 * The server stays the authority: whenever it sends a new list, that is the
 * list. This only covers the gap between the click and the refresh.
 */
export function Designer({ pack, media, elements, catalogue, lists, productSamples, studioName, publicHref }: {
  pack: Package; media: Media[]; elements: PackageElement[]; catalogue: Deliverable[];
  lists: PriceList[];
  productSamples: Record<string, DeliverableSample[]>;
  studioName: string;
  publicHref: string | null;
}) {
  const [name, setName] = useState(pack.name);
  const [about, setAbout] = useState(pack.about ?? '');
  const [price, setPrice] = useState(pack.price === null ? '' : String(pack.price / 100));
  const [editingPrice, setEditingPrice] = useState(false);
  const [section, setSection] = useState<Stage>('presentation');
  const [saveResult, setSaveResult] = useState<'saved' | { error: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editingInclusions, setEditingInclusions] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [textFocus, setTextFocus] = useState<string | null>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const controlsViewport = useRef<HTMLDivElement>(null);
  const previewViewport = useRef<HTMLDivElement>(null);
  const libraryRef = useRef<HTMLElement>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const [overTarget, setOverTarget] = useState(false);
  const [arrival, setArrival] = useState<{ elementId: string; choice: DeliveryChoice; from: Point } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const arrivalRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const ghostMotion = useRef<Animation | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [working, start] = useTransition();
  const { items, currentItems, enqueue, saving } = usePackageEdits(elements, (error) => {
    setProblem(error instanceof Error ? error.message : 'Could not save the package change');
    setArrival(null);
    setAnnouncement('');
  });
  const [drafts, setDrafts] = useState<Record<string, ElementDraft>>({});
  const [clientIds, setClientIds] = useState<Record<string, string>>({});
  const router = useRouter();

  /*
   * The gallery's shape, held here for the same reason the elements are: a
   * press must show at once rather than wait on a round trip. The server
   * stays the authority — whenever it sends a new package, that is the shape.
   */
  const [look, setLook] = useState(pack.design);
  const [download, setDownload] = useState(pack.mayDownload);
  const [list, setList] = useState(pack.priceListId);
  const [gallery, setGallery] = useState(pack.galleryOnAcceptance ?? true);
  const [galleryView, setGalleryView] = useState<PreviewView>('gallery');
  const [serverPackage, setServerPackage] = useState(pack);
  if (serverPackage !== pack) {
    setServerPackage(pack);
    setLook(pack.design);
    setDownload(pack.mayDownload);
    setList(pack.priceListId);
    setGallery(pack.galleryOnAcceptance ?? true);
  }

  /** One fact about how the gallery looks, shown now and saved behind it. */
  const reshape = (part: Partial<GalleryDesign>) => {
    const was = look;
    setLook({ ...look, ...part });
    setProblem(null);
    start(async () => {
      try { await amendPackage({ packageId: pack.id, design: part }); } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
        setLook(was);
      }
    });
  };

  /** What may be done in that gallery, rather than how it looks. */
  const keep = (part: { mayDownload?: boolean; priceListId?: string | null; galleryOnAcceptance?: boolean }) => {
    const wasDownload = download;
    const wasList = list;
    const wasGallery = gallery;
    if (part.mayDownload !== undefined) setDownload(part.mayDownload);
    if (part.priceListId !== undefined) setList(part.priceListId);
    if (part.galleryOnAcceptance !== undefined) setGallery(part.galleryOnAcceptance);
    setProblem(null);
    start(async () => {
      try { await amendPackage({ packageId: pack.id, ...part }); } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
        setDownload(wasDownload);
        setList(wasList);
        setGallery(wasGallery);
      }
    });
  };

  /** A provisional element, standing in until the server sends the real one. */
  function provisional(type: ElementType, deliverableId: string | null): PackageElement {
    return {
      ...freshElement(type),
      id: `pending-${crypto.randomUUID()}`,
      packageId: pack.id,
      type,
      deliverableId,
      answerKind: type === 'ask' ? 'text' : null,
      mediaId: null,
      position: currentItems().length,
    };
  }

  function queueAddition(fresh: PackageElement, input: Parameters<typeof addElement>[0], matches?: (element: PackageElement) => boolean) {
    const existing = matches && currentItems().find(matches);
    if ((existing?.count ?? 0) >= 100_000) return;
    const id = existing?.id ?? fresh.id;
    setProblem(null);
    enqueue({
      show(rows) {
        const current = matches && rows.find(matches);
        return current ? rows.map((row) => row === current ? { ...row, count: (row.count ?? 0) + 1 } : row)
          : [...rows, { ...fresh, id }];
      },
      async save(_, ids) {
        const savedId = await addElement(input);
        ids.set(id, savedId);
        if (id.startsWith('pending-')) setClientIds((current) => ({ ...current, [savedId]: id }));
      },
    });
    return id;
  }

  function addDeliverable(d: Deliverable, selection: Pick<PackageElementDrop, 'film' | 'size'>) {
    const formats = d.highlightFilm?.formats ?? [];
    const sizes = formats.length > 0 ? [] : offeredSizes(d);
    const film = formats.find((format) => format === selection.film) ?? (formats.length === 1 ? formats[0] : undefined);
    const size = sizes.find((option) => sizeKey(option) === sizeKey(selection.size)) ?? (sizes.length === 1 ? sizes[0] : undefined);
    if ((d.highlightFilm && !film) || (sizes.length > 1 && !size)) {
      setProblem('Select a format or size for this deliverable.');
      return;
    }
    const filmConfiguration = d.highlightFilm && film ? configureFilm(d.highlightFilm, film) : null;
    const configurationKey = filmConfigurationKey(filmConfiguration);
    return queueAddition({ ...provisional('deliverable', d.id), filmConfiguration, size }, {
      packageId: pack.id, type: 'deliverable', deliverableId: d.id, filmSelection: film, sizeSelection: size,
    }, (e) => e.type === 'deliverable' && e.deliverableId === d.id &&
      filmConfigurationKey(e.filmConfiguration) === configurationKey && sizeKey(e.size) === sizeKey(size));
  }

  function addElementOfType(type: ElementType) {
    const matches = (type === 'picture' || type === 'video')
      ? (element: PackageElement) => element.type === type && element.mode === 'promised' && !element.mediaId
      : undefined;
    return queueAddition(provisional(type, null), { packageId: pack.id, type }, matches);
  }

  /**
   * Something dragged out of the palette and dropped on the package.
   *
   * The same two acts the buttons perform, chosen by what was dropped — so a
   * deliverable raises a count rather than making a second line whether it
   * was clicked or dragged, and the two gestures cannot drift apart.
   */
  function dropped({ type, deliverableId, film, size }: PackageElementDrop) {
    if (type === 'deliverable' && deliverableId) {
      const d = catalogue.find((x) => x.id === deliverableId);
      return d && addDeliverable(d, { film, size });
    }
    const id = addElementOfType(type);
    if (type === 'text' && id) setTextFocus(id);
    return id;
  }

  function cancelLift() {
    setLifted(null);
    setOverTarget(false);
  }

  function place(choice: DeliveryChoice, from: Point) {
    cancelLift();
    const elementId = dropped(choice.item);
    if (!elementId) return;
    revealIncluded(true);
    setAnnouncement(`${choice.name} added`);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setArrival({ elementId, choice, from });
  }

  const drawGhost = useCallback(() => {
    const node = ghostRef.current;
    if (!node) return;
    const { x, y } = pointer.current;
    const position = { transform: `translate3d(${x}px, ${y}px, 0)` };
    const motion = ghostMotion.current?.effect;
    if (motion instanceof KeyframeEffect) motion.setKeyframes([position, position]);
    else ghostMotion.current = node.animate([position, position], { duration: 1, fill: 'both' });
  }, []);

  const bindGhost = useCallback((node: HTMLDivElement | null) => {
    ghostMotion.current?.cancel();
    ghostMotion.current = null;
    ghostRef.current = node;
    drawGhost();
  }, [drawGhost]);

  function pointerInIncluded(x: number, y: number) {
    const viewport = previewViewport.current;
    const box = viewport?.getBoundingClientRect();
    const section = viewport?.querySelector('#package-page-included')?.getBoundingClientRect();
    return Boolean(box && section && x >= Math.max(box.left, section.left) && x <= Math.min(box.right, section.right)
      && y >= Math.max(box.top, section.top) && y <= Math.min(box.bottom, section.bottom));
  }

  function pointerInLibrary({ x, y }: Point) {
    return Boolean(libraryRef.current?.contains(document.elementFromPoint(x, y)));
  }

  function movePlacement(item: Lifted, point: Point) {
    if (!lifted && item.direction === 'in') revealIncluded(true);
    pointer.current = point;
    setLifted(item);
    setOverTarget(item.direction === 'in' ? pointerInIncluded(point.x, point.y) : pointerInLibrary(point));
    drawGhost();
  }

  function releasePlacement(item: Lifted | null, point: Point) {
    cancelLift();
    if (item?.direction === 'in' && pointerInIncluded(point.x, point.y)) place(item.choice, point);
    if (item?.direction === 'out' && pointerInLibrary(point)) {
      takeOff(item.elementId, true);
      setAnnouncement(`One ${item.label} removed`);
    }
  }

  const bindReturn = useDeliverableDrag(movePlacement, releasePlacement);

  function draftKey(id: string) {
    return clientIds[id] ?? id;
  }

  function draftElement(id: string, draft: ElementDraft) {
    const key = draftKey(id);
    setDrafts((current) => ({ ...current, [key]: { ...current[key], ...draft } }));
  }

  function clearDraft(id: string) {
    const key = draftKey(id);
    setDrafts((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function patchElement(elementId: string, patch: ReturnType<typeof elementUpdate>, clear?: () => void) {
    setProblem(null);
    enqueue({
      show: (rows) => rows.map((row) => row.id === elementId ? { ...row, ...patch } : row),
      async save(resolveId) {
        const id = resolveId(elementId);
        if (!id) return;
        await amendElement({ elementId: id, ...patch });
        clear?.();
      },
    });
  }

  function saveElement(element: PackageElement) {
    const patch = elementUpdate(element, drafts[draftKey(element.id)]);
    if (Object.keys(patch).length === 0) return;
    patchElement(element.id, patch, () => clearDraft(element.id));
  }

  function changeQuantity(element: PackageElement, quantity: string) {
    if (working) return;
    const { count } = elementUpdate(element, { quantity });
    const draft = drafts[draftKey(element.id)];
    if (draft?.quantity !== undefined) {
      if (draft.text === undefined) clearDraft(element.id);
      else draftElement(element.id, { quantity: undefined });
    }
    if (count === undefined || count === element.count) return;
    patchElement(element.id, { count });
  }

  function takeOff(elementId: string, one = false) {
    const rows = currentItems();
    const element = rows.find((row) => row.id === elementId);
    if (!element) return;
    const ids = !one && element.type === 'deliverable' ? rows
      .filter((row) => row.type === 'deliverable' && row.deliverableId === element.deliverableId &&
        filmConfigurationKey(row.filmConfiguration) === filmConfigurationKey(element.filmConfiguration) &&
        sizeKey(row.size) === sizeKey(element.size)).map((row) => row.id) : [elementId];
    setProblem(null);
    ids.forEach(clearDraft);
    enqueue({
      show: (current) => current.flatMap((row) => {
        if (!ids.includes(row.id)) return [row];
        return one && (row.count ?? 0) > 1 ? [{ ...row, count: row.count! - 1 }] : [];
      }),
      async save(resolveId) {
        const persisted = [...new Set(ids.map(resolveId).filter((id) => id !== undefined))];
        if (!persisted.length) return;
        if (one) await removeOneElement({ elementId: persisted[0] });
        else await removeElements({ elementIds: persisted });
      },
    });
  }

  function inclusionTools(id: string, label: string, visual: ReactNode): InclusionTools | undefined {
    const element = items.find((item) => item.id === id);
    if (!element) return;
    const draft = drafts[draftKey(id)];
    return {
      drag: element.type !== 'session' ? bindReturn({ direction: 'out', elementId: id, label, visual }) : undefined,
      lifted: lifted?.direction === 'out' && lifted.elementId === id,
      remove: <button className="q-package-remove q-package-inclusion-remove" type="button"
        aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={() => takeOff(id)}>
        <X size={16} aria-hidden="true" />
      </button>,
      quantity: editingInclusions ? <InclusionQuantity element={element} label={label} draft={draft} working={working || saving}
        onDraft={(quantity) => draftElement(id, { quantity })} onQuantity={(quantity) => changeQuantity(element, quantity)} /> : undefined,
      details: editingInclusions && element.type === 'session' ? <InclusionTerm value={draft?.text ?? element.detail ?? ''}
        changed={draft?.text !== undefined} working={working}
        onDraft={(text) => draftElement(id, { text })} onSave={() => saveElement(element)} /> : undefined,
    };
  }

  const detailsChanged = name !== pack.name || about !== (pack.about ?? '') ||
    price !== (pack.price === null ? '' : String(pack.price / 100));
  const dirty = detailsChanged || Object.keys(drafts).length > 0;
  const published = isPublished(pack);
  const busy = working || saving || uploading;

  function save(finish?: () => void | Promise<void>) {
    if (busy) return;
    const amount = price === '' ? null : Number(price);
    if (!name.trim() || (amount !== null && (amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))))) {
      setSaveResult({ error: 'Enter a name and a valid price.' });
      return;
    }
    setSaveResult(null);
    if (!dirty && !finish) return;
    start(async () => {
      try {
        if (detailsChanged) {
          await amendPackage({ packageId: pack.id, name, about, price: amount === null ? null : Math.round(amount * 100) });
          setName(name.trim());
          setAbout(about.trim());
          setPrice(amount === null ? '' : String(Math.round(amount * 100) / 100));
        }
        for (const element of items) {
          const draft = drafts[draftKey(element.id)];
          if (!draft) continue;
          const patch = elementUpdate(element, draft);
          if (Object.keys(patch).length) await amendElement({ elementId: element.id, ...patch });
          clearDraft(element.id);
        }
        await finish?.();
        setSaveResult('saved');
      } catch (error) {
        setSaveResult({ error: error instanceof Error ? error.message : 'Could not save package' });
      }
    });
  }

  function goTo(stage: Stage) {
    if (stage === section || busy) return;
    const move = () => {
      setSection(stage);
      setEditingInclusions(false);
      setArrival(null);
      cancelLift();
    };
    if (dirty && !published) save(move);
    else move();
  }

  function removeMedia(elementId: string, label: string) {
    return <button className="q-btn q-btn-secondary q-btn-xs q-package-media-remove" type="button" disabled={busy}
      aria-label={label} title={label} onClick={() => takeOff(elementId)}><X size={16} aria-hidden="true" /></button>;
  }

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const previewElements = items.map((element) => ({ ...element, ...elementUpdate(element, drafts[draftKey(element.id)]) }));
  const questionDrafts = Object.fromEntries(items.filter((element) => element.type === 'ask')
    .flatMap(({ id }) => drafts[draftKey(id)] ? [[id, drafts[draftKey(id)]]] : []));
  const presentation = section === 'presentation';
  const fulfillment = section === 'fulfillment';
  const workbench = section === 'included';
  const stageIndex = SECTIONS.findIndex(([key]) => key === section);
  const nextStage = SECTIONS[stageIndex + 1]?.[0];
  const hasCover = previewElements.some((element) => element.mediaId && media.some((one) => one.id === element.mediaId));
  const displayPrice = !editingPrice && price !== '' && Number.isFinite(Number(price)) ? PRICE_FORMAT.format(Number(price)) : price;
  const reviewPrice = price === '' ? 'No price set'
    : Number.isSafeInteger(Math.round(Number(price) * 100)) && Number(price) >= 0
      ? money(Math.round(Number(price) * 100), pack.currency) : 'Invalid price';

  const revealIncluded = useCallback((onlyIfHidden = false) => {
    const viewport = previewViewport.current;
    const included = viewport?.querySelector('#package-page-included');
    if (!viewport || !included) return;
    const box = viewport.getBoundingClientRect();
    const section = included.getBoundingClientRect();
    const visible = Math.min(box.bottom, section.bottom) - Math.max(box.top, section.top);
    if (onlyIfHidden && section.top < box.top + 100 && visible >= Math.min(96, section.height)) return;
    viewport.scrollTop += section.top - box.top - 17;
  }, []);

  useLayoutEffect(() => {
    if (controlsViewport.current) controlsViewport.current.scrollTop = 0;
  }, [section]);

  useLayoutEffect(() => {
    const viewport = previewViewport.current;
    if (!textFocus || !viewport) return;
    const field = viewport.querySelector<HTMLTextAreaElement>(`[data-package-text="${CSS.escape(textFocus)}"]`);
    if (!field) return;
    viewport.scrollTop += field.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 26;
    field.focus({ preventScroll: true });
  }, [textFocus]);

  useLayoutEffect(() => {
    const viewport = previewViewport.current;
    const ghost = arrivalRef.current;
    if (!arrival || !viewport || !ghost) return;
    const tile = viewport.querySelector(`[data-package-element="${CSS.escape(arrival.elementId)}"] .q-package-inclusion-preview`);
    const bounds = viewport.getBoundingClientRect();
    if (!tile) return;
    const artwork = tile.getBoundingClientRect();
    if (artwork.bottom > bounds.bottom) viewport.scrollTop += artwork.bottom - bounds.bottom + 12;
    if (artwork.top < bounds.top) viewport.scrollTop -= bounds.top - artwork.top + 12;
    const landed = tile.getBoundingClientRect();
    const { from } = arrival;
    const position = `translate3d(${landed.x + landed.width / 2}px, ${landed.y + landed.height / 2}px, 0)`;
    const travel = 285;
    const landing = 105;
    const duration = travel + landing;
    const flight = ghost.animate([
      { transform: `translate3d(${from.x}px, ${from.y}px, 0)`, opacity: 1, easing: 'cubic-bezier(.26,.12,.34,1)' },
      { transform: `${position} scale(.94)`, opacity: 1, offset: travel / duration, easing: 'ease-out' },
      { transform: `${position} scale(.9)`, opacity: 0 },
    ], { duration, fill: 'both' });
    const settle = tile.animate([
      { transform: 'scale(1)' },
      { transform: 'translateY(2px) scale(.985)', offset: .42 },
      { transform: 'scale(1)' },
    ], { duration: landing, delay: travel, easing: 'ease-in-out' });
    flight.onfinish = () => setArrival(null);
    return () => { flight.cancel(); settle.cancel(); };
  }, [arrival]);

  return (
    <div className="q-package-builder">
      <header className="q-package-work-header">
        <div>
          <Link className="q-package-back-link" href="/packages" onNavigate={(event) => {
            if (busy) event.preventDefault();
            else if (dirty && published) {
              if (!window.confirm('Leave without saving changes?')) event.preventDefault();
            } else if (dirty) {
              event.preventDefault();
              save(() => router.push('/packages'));
            }
          }}><ArrowLeft size={15} aria-hidden="true" /> Packages</Link>
          <h1 className="q-package-work-title">{name.trim() || 'Untitled package'}</h1>
        </div>
        <div className="q-package-work-actions">
          <span className="q-package-work-state">{published ? 'Published' : 'Draft'}</span>
          <span className="q-builder-save-status" role="status">
            {uploading ? 'Uploading…' : busy ? 'Saving…' : dirty ? 'Unsaved' : saveResult === 'saved' ? 'Saved' : ''}
          </span>
          <button className="q-btn q-btn-secondary q-btn-sm" type="button" disabled={busy || !dirty}
            onClick={() => save()}>{published ? 'Save changes' : 'Save draft'}</button>
          {nextStage && <button className="q-btn q-btn-primary q-btn-sm q-package-next" type="button" disabled={busy}
            onClick={() => goTo(nextStage)}>Continue <ArrowRight size={15} aria-hidden="true" /></button>}
          {section === 'review' && !published && <button className="q-btn q-btn-primary q-btn-sm q-package-next" type="button"
            disabled={busy} onClick={() => save(() => setPackageOffered({ packageId: pack.id, offered: true }))}>
            Publish package <ArrowUpRight size={15} aria-hidden="true" />
          </button>}
        </div>
      </header>
      {saveResult && saveResult !== 'saved' && <p className="q-note q-note-bad" role="alert">{saveResult.error}</p>}

      <div className="q-package-work-surface">
        <aside className="q-package-builder-rail">
          <div className="q-package-builder-nav" role="group" aria-label="Package builder stages">
            {SECTIONS.map(([key, label, Icon]) => (
              <button key={key} type="button" className="q-package-stage" aria-pressed={section === key}
                disabled={busy} onClick={() => goTo(key)}><Icon size={16} aria-hidden="true" />{label}</button>
            ))}
          </div>
          <div className="q-package-builder-controls" ref={controlsViewport}>
            {(presentation || workbench) && (
              <PackageDocument section={presentation ? 'presentation' : 'included'} packageId={pack.id} catalogue={catalogue}
                productSamples={productSamples} elements={previewElements} working={busy}
                mediaInput={mediaInput} onUploading={setUploading}
                lifted={lifted?.direction === 'in' ? lifted.choice : null} libraryRef={libraryRef}
                returning={lifted?.direction === 'out'} overLibrary={lifted?.direction === 'out' && overTarget}
                onAdd={dropped} onPlace={place}
                onMove={(choice, point) => movePlacement({ direction: 'in', choice, visual: choice.visual }, point)}
                onRelease={(choice, point) => releasePlacement(choice && { direction: 'in', choice, visual: choice.visual }, point)} />
            )}

            {presentation && (
              <PackageElementControls elements={items} drafts={questionDrafts} working={busy}
                onDraft={draftElement} onRemove={takeOff} onPreview={() => {
                  const viewport = previewViewport.current;
                  const form = viewport?.querySelector<HTMLElement>('#package-request');
                  if (!viewport || !form) return;
                  viewport.scrollTop += form.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
                  form.focus({ preventScroll: true });
                }} />
            )}

            {section === 'review' && (
              <PackageReview name={name} price={reviewPrice}
                cover={hasCover} deliverables={sayPromises(promisesOf(previewElements, catalogue))} automatic={gallery}
                published={published} publicHref={publicHref} onEdit={goTo} />
            )}

            {fulfillment && (
              <>
                <GallerySettings design={look} automatic={gallery} mayDownload={download} list={list} lists={lists} working={working}
                  onDesign={(part) => { setGalleryView('gallery'); reshape(part); }}
                  onAutomatic={(automatic) => { setGalleryView('gallery'); keep({ galleryOnAcceptance: automatic }); }}
                  onDownload={(allowed) => { setGalleryView(0); keep({ mayDownload: allowed }); }}
                  onList={(priceListId) => { setGalleryView('gallery'); keep({ priceListId }); }} />
                <GalleryPreview design={look} automatic={gallery} mayDownload={download} priceList={lists.find((one) => one.id === list)}
                  name={name} studioName={studioName} media={media} view={galleryView} setView={setGalleryView} saving={working} />
              </>
            )}

            {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
          </div>
        </aside>

        <section className="q-package-work-canvas" aria-label="Package page">
          <div className="q-package-page-preview" ref={previewViewport}
            role="region" aria-label="Customer package preview" tabIndex={0}>
            <CustomerPackagePage studioName={studioName} packageId={pack.id} content={{
              name, about, price, currency: pack.currency, elements: previewElements, media, catalogue, productSamples,
              onDrop: presentation && !busy ? dropped : undefined,
              priceEditor: (presentation || workbench) ? <label className="q-o-price q-package-inline-price">
                <span>{pack.currency}</span>
                <input className="q-package-inline-field" inputMode="decimal" placeholder="Set package price" value={displayPrice}
                  aria-label={`Package price (${pack.currency})`} disabled={working}
                  onFocus={() => setEditingPrice(true)} onBlur={() => setEditingPrice(false)}
                  onChange={(event) => setPrice(event.target.value)} />
              </label> : undefined,
              presentationEditor: presentation ? {
                title: <textarea className="q-o-name q-package-inline-field" aria-label="Package name" rows={1} required
                  disabled={working} value={name} onChange={(event) => setName(event.target.value)} />,
                description: <textarea className="q-o-desc q-package-inline-field" aria-label="Description" rows={1}
                  placeholder="Add description" disabled={working} value={about} onChange={(event) => setAbout(event.target.value)} />,
                cover: (element) => <div className="q-package-cover-actions">
                  <button className="q-btn q-btn-secondary q-btn-xs q-package-next" type="button" disabled={busy}
                    onClick={() => mediaInput.current?.click()}>
                    <ImagePlus size={16} aria-hidden="true" />{element ? 'Add sample media' : 'Add cover'}
                  </button>
                  {element && removeMedia(element.id, 'Remove cover')}
                </div>,
                removeSample: (element, kind) => removeMedia(element.id, kind === 'video' ? 'Remove sample video' : 'Remove sample image'),
                textKey: (element) => draftKey(element.id),
                text: (element) => <>
                  <textarea className="q-o-txt q-package-inline-field" aria-label="Page text" rows={2}
                    data-package-text={draftKey(element.id)} placeholder="Add page text"
                    disabled={working} value={element.body ?? ''}
                    onChange={(event) => draftElement(element.id, { text: event.target.value })} />
                  <button className="q-package-remove" type="button" aria-label="Remove page text" title="Remove page text"
                    disabled={busy} onClick={() => takeOff(element.id)}><X size={16} aria-hidden="true" /></button>
                </>,
              } : undefined,
              inclusionEditor: workbench ? {
                dragging: lifted?.direction === 'in', over: lifted?.direction === 'in' && overTarget, tools: inclusionTools,
                controls: <>
                  {editingInclusions && <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={working}
                    onClick={() => addElementOfType('session')}>Add session term</button>}
                  <button className="q-btn q-btn-ghost q-btn-xs" type="button" aria-pressed={editingInclusions}
                    onClick={() => setEditingInclusions(!editingInclusions)}>
                    {editingInclusions ? 'Done editing' : 'Edit contents'}
                  </button>
                </>,
              } : undefined,
            }} />
          </div>
          <span className="q-sr" role="status">{announcement}</span>
        </section>
      </div>
      {lifted && createPortal(
        <div className="q-package-drag-position" ref={bindGhost} aria-hidden="true">
          <div className="q-package-drag-object" data-over={overTarget || undefined}>{lifted.visual}</div>
        </div>, document.body)}
      {arrival && createPortal(
        <div className="q-package-drag-position q-package-arrival" ref={arrivalRef} aria-hidden="true">
          <div className="q-package-drag-object" data-over>{arrival.choice.visual}</div>
        </div>, document.body)}
    </div>
  );
}
