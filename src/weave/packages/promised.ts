import { weave as db } from '@/weave/db';
import { questionsIn, type PackageElement, type PackageQuestion } from './elements';
import { physicalSize, type Deliverable } from '@/weave/deliverables/shape';
import { readDeliverables } from '@/weave/deliverables/queries';

/**
 * What a package promises, read off its elements.
 *
 * Deliberately NOT in elementActions.ts: that file is `'use server'`, so
 * every export there is a public endpoint, and an endpoint taking a
 * studio_id as an argument is a tenancy hole wearing a parameter. These
 * functions take a studio id because their callers already established it.
 */

type Row = {
  id: string; package_id: string; type: PackageElement['type'];
  mode: PackageElement['mode']; deliverable_id: string | null;
  count: number | null; body: string | null; detail: string | null;
  answer_kind: PackageElement['answerKind'];
  media_id: string | null; position: number;
  film_configuration: PackageElement['filmConfiguration'];
  size_width_mm: number | null; size_height_mm: number | null;
};

const SELECT = 'id, package_id, type, mode, deliverable_id, count, body, detail, answer_kind, media_id, position, film_configuration, size_width_mm, size_height_mm';

/** Every element of these packages, in the order a client meets them. */
export async function elementsOf(
  studioId: string, packageIds: string[],
): Promise<PackageElement[]> {
  if (packageIds.length === 0) return [];
  const { data, error } = await db.from('package_elements').select(SELECT)
    .eq('studio_id', studioId).in('package_id', packageIds)
    .order('position', { ascending: true }).order('created_at', { ascending: true });
  if (error) {
    console.error('Could not read the package elements:', error);
    return [];
  }
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id, packageId: r.package_id, type: r.type, mode: r.mode,
    deliverableId: r.deliverable_id, count: r.count, body: r.body, detail: r.detail,
    answerKind: r.answer_kind,
    mediaId: r.media_id, position: r.position,
    filmConfiguration: r.film_configuration,
    size: physicalSize({ widthMm: r.size_width_mm, heightMm: r.size_height_mm }),
  }));
}

export async function questionsForPackage(studioId: string, packageId: string): Promise<PackageQuestion[]> {
  const { data, error } = await db.from('package_elements').select('id, type, body, answer_kind')
    .eq('studio_id', studioId).eq('package_id', packageId).eq('type', 'ask')
    .order('position', { ascending: true }).order('created_at', { ascending: true });
  if (error) throw new Error('Could not read the package questions. Try again.');
  return questionsIn(((data ?? []) as Pick<Row, 'id' | 'type' | 'body' | 'answer_kind'>[])
    .map(({ id, type, body, answer_kind }) => ({ id, type, body, answerKind: answer_kind })));
}

/**
 * This studio's catalogue, for counting a promise against.
 *
 * Read here rather than through the deliverables action, which is a
 * `'use server'` endpoint and takes no studio id by design.
 */
export function catalogueOf(studioId: string, ids?: string[]): Promise<Deliverable[]> {
  return readDeliverables(studioId, ids);
}
