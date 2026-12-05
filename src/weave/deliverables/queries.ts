import 'server-only';

import { weave as db } from '@/weave/db';
import type { Deliverable, DeliverableSample } from './shape';

export const SAMPLE_BUCKET = 'weave-files';

export async function readDeliverables(studioId: string, ids?: string[]): Promise<Deliverable[]> {
  if (ids?.length === 0) return [];
  const query = db.from('deliverables')
    .select('id, name, kind, category, description, unit_label, library_key, width_mm, height_mm, additional_sizes, shown_as, position, highlight_film')
    .eq('studio_id', studioId)
    .order('position').order('created_at');
  if (ids) query.in('id', ids);
  const { data, error } = await query;
  if (error) {
    console.error('Could not read deliverables:', error.code);
    return [];
  }
  return data.map((row) => ({
    id: row.id, name: row.name, kind: row.kind, category: row.category,
    description: row.description, unitLabel: row.unit_label, libraryKey: row.library_key,
    highlightFilm: row.highlight_film,
    widthMm: row.width_mm, heightMm: row.height_mm, additionalSizes: row.additional_sizes,
    shownAs: row.shown_as, position: row.position,
  }));
}

export function sampleFolder(studioId: string, deliverableId: string): string {
  return `${studioId}/deliverables/${deliverableId}/`;
}

export function isSamplePath(studioId: string, deliverableId: string, path: string): boolean {
  const folder = sampleFolder(studioId, deliverableId);
  return path.startsWith(folder) && /^[a-f0-9-]{36}\.[a-z0-9]+$/.test(path.slice(folder.length));
}

/** Public callers pass only products included in the published offer being viewed. */
export async function deliverableSamples(studioId: string, ids: string[], mode: 'all' | 'cover-photo' = 'all'): Promise<Record<string, DeliverableSample[]>> {
  if (ids.length === 0) return {};
  const query = db.from('deliverable_samples')
    .select('id, deliverable_id, storage_path, kind')
    .eq('studio_id', studioId).in('deliverable_id', ids)
    .order('created_at').order('id');
  if (mode === 'cover-photo') query.eq('kind', 'image');
  const { data, error } = await query;
  if (error) {
    console.error('Could not read deliverable samples:', error.code);
    return {};
  }

  const covered = new Set<string>();
  const rows = data.filter((row) => {
    if (!isSamplePath(studioId, row.deliverable_id, row.storage_path)) return false;
    if (mode === 'all') return true;
    if (covered.has(row.deliverable_id)) return false;
    covered.add(row.deliverable_id);
    return true;
  });
  if (rows.length === 0) return {};
  const { data: signed } = await db.storage.from(SAMPLE_BUCKET)
    .createSignedUrls(rows.map((row) => row.storage_path), 3600);
  const urls = new Map(signed?.map(({ path, signedUrl }) => [path, signedUrl]));
  const samples: Record<string, DeliverableSample[]> = {};
  for (const row of rows) {
    const url = urls.get(row.storage_path);
    if (url) (samples[row.deliverable_id] ??= []).push({ id: row.id, kind: row.kind, url });
  }
  return samples;
}
