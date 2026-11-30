import { describe, it, expect } from 'vitest';
import { promisesOf, sayPromises, type PackageElement } from '@/weave/packages/elements';
import {
  isPublished, sayPromise, sayPromiseToClient, slotSize, standingOfPromise, type Package,
} from '@/weave/packages/shape';

const pack: Package = {
  id: 'p', name: 'The whole wedding day', about: null, price: 8_500_000, currency: 'NGN',
  design: { theme: 'paper', font: 'modern', grid: 'story', coverStyle: 'single' },
  priceListId: null, mayDownload: true, publishedAt: null, position: 0,
};

const picture = (count: number): PackageElement => ({
  id: 'picture', packageId: pack.id, type: 'picture', mode: 'promised', count,
  body: null, detail: null, answerKind: null, deliverableId: null, mediaId: null, position: 0,
});

describe('what a package says', () => {
  it('summarizes promised pictures and films from the layout', () => {
    const film: PackageElement = { ...picture(1), id: 'film', type: 'video' };
    const sample: PackageElement = { ...picture(1), id: 'sample', mode: 'shown', count: null, mediaId: 'media' };
    expect(sayPromises(promisesOf([film, picture(400), sample], []))).toBe('400 images, 1 film');
  });

  it('says a promise is missing rather than leaving a gap', () => {
    expect(sayPromises(promisesOf([], []))).toBe('No promise set');
  });

  it('counts one picture as one', () => {
    expect(sayPromises(promisesOf([picture(1)], []))).toBe('1 image');
  });

  it('is only offered once it has been published', () => {
    expect(isPublished(pack)).toBe(false);
    expect(isPublished({ ...pack, publishedAt: '2026-11-20T00:00:00Z' })).toBe(true);
  });
});

describe('a gallery against its promise', () => {
  it('is filling while there is room', () => {
    expect(standingOfPromise(120, 400))
      .toEqual({ kind: 'filling', have: 120, promised: 400, left: 280 });
  });

  it('is met exactly on the number, not approximately', () => {
    expect(standingOfPromise(400, 400).kind).toBe('met');
  });

  /*
   * Past the promise is not an error — it is the studio giving more, or the
   * client buying extras. Either way it should be visible rather than
   * discovered in an argument.
   */
  it('is over when there are more than were promised', () => {
    expect(standingOfPromise(412, 400))
      .toEqual({ kind: 'over', have: 412, promised: 400, extra: 12 });
  });

  it('has no standing to report when nothing was promised', () => {
    expect(standingOfPromise(37, null)).toEqual({ kind: 'unpromised', have: 37 });
  });
});

describe('how the promise is said', () => {
  it('tells the studio what is left to do', () => {
    expect(sayPromise(0, 400)).toBe('0 of 400 delivered. 400 outstanding.');
    expect(sayPromise(400, 400)).toBe('400 of 400 delivered.');
    expect(sayPromise(412, 400)).toBe('412 delivered. 12 above the agreed 400.');
  });

  it('says the absence of a promise rather than nothing at all', () => {
    expect(sayPromise(0, null)).toBe('No images. No count agreed.');
    expect(sayPromise(9, null)).toBe('9 images. No count agreed.');
  });

  /*
   * The client is owed a different sentence. "400 still to come" is the
   * studio's workload; what the client wants to know is what they are
   * getting against what they agreed.
   */
  it('says something else entirely to the client', () => {
    expect(sayPromiseToClient(120, 400)).toBe('120 of 400 images delivered.');
    expect(sayPromiseToClient(412, 400))
      .toBe('412 images delivered, 12 above your package.');
  });

  it('says nothing to a client who was promised no number', () => {
    expect(sayPromiseToClient(9, null)).toBeNull();
  });
});

describe('how big to draw what was promised', () => {
  /*
   * Four squares say "these are yours"; four hundred marks say "that many".
   * Both are drawn in full, because capping the count and writing "+376
   * more" turns the shape back into a figure with a caption.
   */
  it('draws a handful large enough to count', () => {
    expect(slotSize(1)).toBe('large');
    expect(slotSize(4)).toBe('large');
    expect(slotSize(8)).toBe('large');
  });

  it('shrinks once there are too many to count at a glance', () => {
    expect(slotSize(9)).toBe('medium');
    expect(slotSize(48)).toBe('medium');
  });

  it('goes to marks when the number is the point', () => {
    expect(slotSize(49)).toBe('small');
    expect(slotSize(400)).toBe('small');
    expect(slotSize(5000)).toBe('small');
  });
});
