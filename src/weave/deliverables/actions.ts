'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { DELIVERABLE_LIBRARY } from './library';
import { validateFilmOffering, type FilmOffering } from './highlightFilm';
import { SAMPLE_BUCKET, isSamplePath, readDeliverables, sampleFolder } from './queries';
import { SAMPLE_FORMAT_MESSAGE, sampleFormat } from './sampleTypes';
import { DELIVERABLE_CATEGORIES, sizeKey, validDimension, type Deliverable, type DeliverableCategory, type DeliverableKind, type PhysicalSize, type ShownAs } from './shape';

function productCategory(category: DeliverableCategory | null) {
  if (category !== null && !Object.hasOwn(DELIVERABLE_CATEGORIES, category)) {
    throw new Error('Choose a product category.');
  }
  return category;
}

function deliveryKind(kind: DeliverableKind) {
  if (kind !== 'physical' && kind !== 'digital') throw new Error('Choose a delivery type.');
  return kind;
}

function refreshDeliverables(deliverableId?: string) {
  revalidatePath('/deliverables');
  if (deliverableId) revalidatePath(`/deliverables/${deliverableId}`);
  revalidatePath('/packages/[id]', 'page');
  revalidatePath('/packages/[id]/edit', 'page');
  revalidatePath('/s/[slug]/[packageId]', 'page');
  revalidatePath('/store');
}

export async function deliverables(): Promise<Deliverable[]> {
  const who = await whoIsAsking();
  return who ? readDeliverables(who.studioId) : [];
}

async function nextPosition(studioId: string): Promise<number> {
  const { count } = await db.from('deliverables')
    .select('id', { count: 'exact', head: true })
    .eq('studio_id', studioId);
  return count ?? 0;
}

export async function addDeliverable(input: {
  name: string; kind: DeliverableKind; category?: DeliverableCategory | null;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');

  const name = input.name.trim();
  if (!name) throw new Error('Enter a product name.');
  const { data, error } = await db.from('deliverables').insert({
    studio_id: who.studioId, name, kind: deliveryKind(input.kind),
    category: productCategory(input.category ?? null), position: await nextPosition(who.studioId),
  }).select('id').single();

  if (error) throw new Error('Could not add the deliverable.');
  refreshDeliverables();
  return { id: data.id };
}

export async function addLibraryDeliverable(key: string, sizeSelection?: PhysicalSize): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');

  const starter = DELIVERABLE_LIBRARY.find((entry) => entry.key === key);
  if (!starter) throw new Error('Library product unavailable.');
  const size = starter.suggestedSizes?.find((option) => sizeKey(option) === sizeKey(sizeSelection));
  if (sizeSelection && !size) throw new Error('Library size unavailable.');
  const { data, error } = await db.from('deliverables').upsert({
    studio_id: who.studioId, library_key: starter.key, name: starter.name, kind: starter.kind,
    category: starter.category, description: starter.description, unit_label: starter.unitLabel,
    width_mm: size?.widthMm ?? starter.widthMm, height_mm: size?.heightMm ?? starter.heightMm, shown_as: starter.shownAs,
    highlight_film: starter.highlightFilm ?? null,
    position: await nextPosition(who.studioId),
  }, { onConflict: 'studio_id,library_key', ignoreDuplicates: true }).select('id').maybeSingle();

  if (error) throw new Error('Could not add the library product.');
  if (data) {
    refreshDeliverables();
    return { id: data.id };
  }
  const { data: existing } = await db.from('deliverables').select('id')
    .eq('studio_id', who.studioId).eq('library_key', starter.key).maybeSingle();
  if (!existing) throw new Error('Could not open the library product.');
  if (size) {
    const { data: updated, error: sizeError } = await db.rpc('add_library_deliverable_size', {
      p_studio_id: who.studioId, p_deliverable_id: existing.id,
      p_width_mm: size.widthMm, p_height_mm: size.heightMm,
    });
    if (sizeError || !updated) throw new Error('Could not add this size to the studio deliverable.');
  }
  refreshDeliverables();
  return { id: existing.id };
}

export async function amendDeliverable(input: {
  deliverableId: string;
  name?: string;
  kind?: DeliverableKind;
  category?: DeliverableCategory | null;
  description?: string | null;
  unitLabel?: string | null;
  widthMm?: number | null;
  heightMm?: number | null;
  additionalSizes?: PhysicalSize[];
  shownAs?: ShownAs | null;
  highlightFilm?: FilmOffering;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error('Enter a product name.');
    patch.name = name;
  }
  if (input.category !== undefined) patch.category = productCategory(input.category);
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.unitLabel !== undefined) patch.unit_label = input.unitLabel?.trim() || null;
  if (input.widthMm !== undefined) patch.width_mm = input.widthMm;
  if (input.heightMm !== undefined) patch.height_mm = input.heightMm;
  if ([input.widthMm, input.heightMm].some((mm) => mm != null && !validDimension(mm))) {
    throw new Error('Enter valid dimensions.');
  }
  if (input.additionalSizes !== undefined) {
    if (!Array.isArray(input.additionalSizes) || input.additionalSizes.some((size) =>
      !size || !validDimension(size.widthMm) || !validDimension(size.heightMm))) {
      throw new Error('Enter a width and height for each size.');
    }
    if (input.additionalSizes.length > 0 && (input.widthMm == null || input.heightMm == null)) {
      throw new Error('Enter a width and height for the default size.');
    }
    const sizeKeys = new Set(input.additionalSizes.map(sizeKey));
    if (sizeKeys.size !== input.additionalSizes.length || (
      input.widthMm != null && input.heightMm != null && sizeKeys.has(sizeKey({ widthMm: input.widthMm, heightMm: input.heightMm }))
    )) throw new Error('Each size must be unique.');
    patch.additional_sizes = input.additionalSizes.map(({ widthMm, heightMm }) => ({ widthMm, heightMm }));
  }
  if (input.shownAs !== undefined) patch.shown_as = input.shownAs;
  if (input.highlightFilm !== undefined) {
    patch.highlight_film = validateFilmOffering(input.highlightFilm);
  }
  if (input.kind !== undefined) {
    patch.kind = deliveryKind(input.kind);
    if (input.kind === 'digital') {
      patch.width_mm = null;
      patch.height_mm = null;
      patch.shown_as = null;
      patch.additional_sizes = [];
    }
  }

  if (Object.keys(patch).length === 0) return;
  const { data, error } = await db.from('deliverables').update(patch)
    .eq('id', input.deliverableId).eq('studio_id', who.studioId).select('id').maybeSingle();

  if (error || !data) throw new Error('Could not save the deliverable.');
  refreshDeliverables(input.deliverableId);
}

async function removeSampleObjects(studioId: string, deliverableId: string, paths: string[]) {
  const ours = paths.filter((path) => isSamplePath(studioId, deliverableId, path));
  if (ours.length === 0) return;
  const { error } = await db.storage.from(SAMPLE_BUCKET).remove(ours);
  if (error) console.error('Could not clean up deliverable samples:', error.name);
}

export async function removeDeliverable(input: { deliverableId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');

  const { data: media, error: readError } = await db.from('deliverable_samples').select('storage_path')
    .eq('studio_id', who.studioId).eq('deliverable_id', input.deliverableId);
  if (readError) throw new Error('Could not read the product samples.');

  const { error } = await db.from('deliverables').delete()
    .eq('id', input.deliverableId).eq('studio_id', who.studioId);
  if (error?.code === '23503') throw new Error('Remove this deliverable from its packages and price lists first.');
  if (error) throw new Error('Could not remove the deliverable.');

  await removeSampleObjects(who.studioId, input.deliverableId, media.map((sample) => sample.storage_path));
  refreshDeliverables(input.deliverableId);
}

async function sampleOwner(deliverableId: string) {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');
  const { data } = await db.from('deliverables').select('id')
    .eq('studio_id', who.studioId).eq('id', deliverableId).maybeSingle();
  if (!data) throw new Error('Deliverable unavailable.');
  return who.studioId;
}

export async function prepareDeliverableSample(deliverableId: string, mimeType: string) {
  const format = sampleFormat(mimeType);
  if (!format) throw new Error(SAMPLE_FORMAT_MESSAGE);
  const studioId = await sampleOwner(deliverableId);
  const path = `${sampleFolder(studioId, deliverableId)}${randomUUID()}.${format.extension}`;
  const { data, error } = await db.storage.from(SAMPLE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error('Could not prepare the sample upload.');
  return { path: data.path, token: data.token };
}

export async function recordDeliverableSample(deliverableId: string, path: string): Promise<void> {
  const studioId = await sampleOwner(deliverableId);
  if (!isSamplePath(studioId, deliverableId, path)) throw new Error('Sample unavailable.');

  const { data } = await db.storage.from(SAMPLE_BUCKET).info(path);
  const format = sampleFormat(data?.contentType ?? '');
  if (!format || data?.size === 0 || !path.endsWith(`.${format.extension}`)) {
    throw new Error('Could not read the uploaded sample.');
  }

  const { error } = await db.from('deliverable_samples').upsert({
    studio_id: studioId, deliverable_id: deliverableId, storage_path: path, kind: format.kind,
  }, { onConflict: 'storage_path', ignoreDuplicates: true });
  if (error) throw new Error('Could not save the sample.');
  refreshDeliverables(deliverableId);
}

export async function removeDeliverableSample(deliverableId: string, sampleId: string): Promise<void> {
  const studioId = await sampleOwner(deliverableId);
  const { data, error } = await db.from('deliverable_samples').delete()
    .eq('id', sampleId).eq('studio_id', studioId).eq('deliverable_id', deliverableId)
    .select('storage_path').maybeSingle();
  if (error) throw new Error('Could not remove the sample.');
  if (data) await removeSampleObjects(studioId, deliverableId, [data.storage_path]);
  refreshDeliverables(deliverableId);
}
