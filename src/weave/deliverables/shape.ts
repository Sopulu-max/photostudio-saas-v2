import type { FilmOffering } from './highlightFilm';

/**
 * What a studio delivers.
 *
 * The catalogue of things this studio hands over — a retouched image, a
 * highlight film, an 8×10 framed print. A deliverable has NO price: what it
 * costs is a fact about selling it, and belongs to the price list that sells
 * it. A package includes deliverables that are already paid for.
 */

/**
 * Two, and only two, because the engine performs exactly two acts: a digital
 * thing is fulfilled by handing over the file, a physical thing has to be
 * made and sent. Lustre or matte, album or canvas, is the studio's own word.
 */
export type DeliverableKind = 'digital' | 'physical';

export const DELIVERABLE_CATEGORIES = {
  photography: 'Photography',
  video: 'Video',
  printing: 'Printing',
  design: 'Design',
} as const;

export type DeliverableCategory = keyof typeof DELIVERABLE_CATEGORIES;

export type DeliverableSample = { id: string; kind: 'image' | 'video'; url: string };

/** How the engine draws it on a wall. Three distinct renderings. */
export type ShownAs = 'print' | 'framed' | 'canvas';
export type PhysicalSize = { widthMm: number; heightMm: number };

export type Deliverable = {
  id: string;
  /** The studio's own word, shown exactly as typed. */
  name: string;
  category: DeliverableCategory | null;
  description: string | null;
  unitLabel: string | null;
  libraryKey: string | null;
  highlightFilm?: FilmOffering | null;
  kind: DeliverableKind;
  /** Millimetres, stated by the studio. Physical things only. */
  widthMm: number | null;
  heightMm: number | null;
  additionalSizes?: PhysicalSize[];
  shownAs: ShownAs | null;
  /*
   * `fillsGallery` was here, and it marked the catalogue rows that were not
   * really products — the ones that behaved like the gallery's own slots. A
   * flag saying "this row is in the wrong table" is the table admitting it.
   * Images and films are what a gallery is made of and are promised natively
   * now, so nothing fills a gallery from here. The column survives one more
   * deploy, false on every row and read by nothing.
   */
  position: number;
};

export function categoryLabel(category: DeliverableCategory | null): string {
  return category ? DELIVERABLE_CATEGORIES[category] : 'Uncategorized';
}

/** Inches, for a studio that thinks in them. One decimal, trailing zero cut. */
function inches(mm: number): string {
  const n = Math.round((mm / 25.4) * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * The size, in the units a photographer says out loud.
 *
 * Stored in millimetres because that is unambiguous, said in inches because
 * that is what "8×10" means to the person reading it.
 */
export function saySize(d: Pick<Deliverable, 'widthMm' | 'heightMm'>): string | null {
  if (d.widthMm === null || d.heightMm === null) return null;
  return `${inches(d.widthMm)}×${inches(d.heightMm)}in`;
}

export function physicalSize(d: Pick<Deliverable, 'widthMm' | 'heightMm'>): PhysicalSize | null {
  return d.widthMm === null || d.heightMm === null ? null : { widthMm: d.widthMm, heightMm: d.heightMm };
}

export function offeredSizes(d: Pick<Deliverable, 'widthMm' | 'heightMm' | 'additionalSizes'>): PhysicalSize[] {
  const primary = physicalSize(d);
  return primary ? [primary, ...(d.additionalSizes ?? [])] : [];
}

export function sizeKey(size?: PhysicalSize | null): string {
  return size ? `${size.widthMm}×${size.heightMm}` : '';
}

export function validDimension(mm: number): boolean {
  return Number.isInteger(mm) && mm > 0 && mm <= 2147483647;
}

/**
 * What this is, in one line.
 *
 * Leads with what the engine will actually do, because that is the part a
 * studio cannot see by reading the name: "Album" tells you nothing about
 * whether somebody has to post it.
 */
export function sayDeliverable(d: Deliverable): string {
  if (d.kind === 'digital') return 'A file, handed over';
  const size = saySize(d);
  const shown = d.shownAs ?? 'print';
  return size ? `${shown}, ${size}, made and posted` : `${shown}, made and posted`;
}

/** Whether this is something that gets hung, and so can stand in a room scene. */
export function hangs(d: Deliverable): boolean {
  return d.kind === 'physical' && d.widthMm !== null && d.heightMm !== null;
}
