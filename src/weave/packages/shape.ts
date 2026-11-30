import type { GalleryDesign } from '@/weave/galleries/shape';

/**
 * What a studio offers, and what it promises.
 *
 * A PACKAGE IS THE GALLERY. Not a description of one and not a thing that
 * makes one: the empty shape a client buys is the same shape that arrives
 * full. It carries the gallery's own appearance, and acceptance inherits it.
 *
 * It did not, for a while. Acceptance copied ONE INTEGER — how many pictures
 * — and the gallery was then born out of a separate gallery template with its
 * own sections and its own look. The squares a studio laid out and the
 * squares a client later opened were two different sets of squares that
 * happened to agree on a number. Templates are gone; the package performs
 * that act itself.
 */

export type Package = {
  id: string;
  name: string;
  about: string | null;
  price: number | null;
  currency: string;
  /**
   * `picturesPromised` was here: a number a studio typed beside its layout,
   * so a package could show four slots and promise six. The promise is
   * counted off the slots now — see `promisesOf`. The column survives one
   * more deploy, read by nothing.
   */
  /** The shape of the gallery this package makes, carried on the package. */
  design: GalleryDesign;
  /** What a client may be sold from that gallery. Null means nothing. */
  priceListId: string | null;
  mayDownload: boolean;
  publishedAt: string | null;
  position: number;
};

/** Offered at the studio's public address. A thing that happened, not a status. */
export function isPublished(p: Package): boolean {
  return p.publishedAt !== null;
}

/*
 * `sayPackage` was here, and it read `picturesPromised` — the column a studio
 * stopped being able to type into when packages became layouts. So the
 * storefront list said "Image count not set" under a package whose own page,
 * one click away, said "7 images, 4 × 8x10 framed, 1 × Album spread". Two
 * public pages, adjacent, one of them lying. A package says itself with
 * `sayPromises(promisesOf(...))` now, counted off the same slots everywhere.
 *
 * `sayShape` was here too, naming the gallery template a package pointed at.
 * There are no templates.
 */

/**
 * How big to draw each container.
 *
 * A promise of four and a promise of four hundred are different pictures, and
 * both should be drawn in full — four large squares say "these are yours",
 * four hundred small marks say "that many". Capping the count and writing
 * "+376 more" would turn the shape back into a number with a label, which is
 * the thing a reading must never be.
 */
export type SlotSize = 'large' | 'medium' | 'small';

export function slotSize(promised: number): SlotSize {
  if (promised <= 8) return 'large';
  if (promised <= 48) return 'medium';
  return 'small';
}

/**
 * How full a gallery is against what was promised.
 *
 * DERIVED, every time. The promise is a count, never four hundred empty rows:
 * materialising it would be fabricating structure, and the rows would
 * disagree with the package the first time one of them changed.
 *
 * Past the promise is not an error. It is the studio giving more than it
 * agreed, or extras the client is buying, and either way somebody should be
 * able to see it rather than discover it in an argument.
 */
export type Standing =
  | { kind: 'unpromised'; have: number }
  | { kind: 'filling'; have: number; promised: number; left: number }
  | { kind: 'met'; have: number; promised: number }
  | { kind: 'over'; have: number; promised: number; extra: number };

export function standingOfPromise(have: number, promised: number | null): Standing {
  if (promised === null) return { kind: 'unpromised', have };
  if (have > promised) return { kind: 'over', have, promised, extra: have - promised };
  if (have === promised) return { kind: 'met', have, promised };
  return { kind: 'filling', have, promised, left: promised - have };
}

/** Said to the studio, as a state of the work rather than a ratio. */
export function sayPromise(have: number, promised: number | null): string {
  const s = standingOfPromise(have, promised);
  switch (s.kind) {
    case 'unpromised':
      return s.have === 0
        ? 'No images. No count agreed.'
        : `${s.have} images. No count agreed.`;
    case 'filling':
      return `${s.have} of ${s.promised} delivered. ${s.left} outstanding.`;
    case 'met':
      return `${s.promised} of ${s.promised} delivered.`;
    case 'over':
      return `${s.have} delivered. ${s.extra} above the agreed ${s.promised}.`;
  }
}

/** Said to the client, who is owed a different sentence from the studio's. */
export function sayPromiseToClient(have: number, promised: number | null): string | null {
  const s = standingOfPromise(have, promised);
  if (s.kind === 'unpromised') return null;
  if (s.kind === 'filling') {
    return `${s.have} of ${s.promised} images delivered.`;
  }
  if (s.kind === 'met') return `All ${s.promised} images delivered.`;
  return `${s.have} images delivered, ${s.extra} above your package.`;
}
