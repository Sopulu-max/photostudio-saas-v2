import 'server-only';

import { weave as db } from '@/weave/db';
import { promisesOf, sayPromises, type PackageElement } from '@/weave/packages/elements';
import { catalogueOf, elementsOf } from '@/weave/packages/promised';
import type { PackageChoice } from './packageSelection';

export async function bookingPackageChoices(studioId: string, publicOnly = false): Promise<PackageChoice[]> {
  const query = db.from('packages').select('id, name, price, currency').eq('studio_id', studioId)
    .order('position').order('created_at');
  if (publicOnly) query.not('published_at', 'is', null);
  const { data: packs } = await query.throwOnError();
  if (!packs?.length) return [];

  const [elements, deliverables] = await Promise.all([
    elementsOf(studioId, packs.map((pack) => pack.id)),
    catalogueOf(studioId),
  ]);
  const elementsByPackage = new Map<string, PackageElement[]>();
  for (const element of elements) {
    const group = elementsByPackage.get(element.packageId);
    if (group) group.push(element);
    else elementsByPackage.set(element.packageId, [element]);
  }
  return packs.map(({ id, name, price, currency }) => ({
    id, name, price, currency,
    promise: sayPromises(promisesOf(elementsByPackage.get(id) ?? [], deliverables)),
  }));
}
