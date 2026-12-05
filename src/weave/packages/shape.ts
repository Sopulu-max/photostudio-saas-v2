import type { GalleryDesign } from '@/weave/galleries/shape';

/**
 * What a studio offers, and what it promises.
 *
 * The public offer has its own presentation and inclusions. The package also
 * carries fulfillment defaults for a gallery opened when a booking is accepted.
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
  /** Whether accepting a booking with this package opens a gallery. */
  galleryOnAcceptance?: boolean;
  /** The starting appearance of a gallery opened from this package. */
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
