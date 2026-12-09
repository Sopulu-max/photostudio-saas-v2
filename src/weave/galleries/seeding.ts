/**
 * What a gallery is born as.
 *
 * Two things create galleries and they disagreed. `makeGallery` seeded design
 * and sections from a template; `galleryForAcceptedJob` — the path that runs
 * on its own, without anybody choosing anything — inserted a bare row with no
 * design and NO SECTIONS, and `fillGallery` cannot put a picture into a
 * gallery that has none. So the automatic path produced a gallery the studio
 * had to repair by hand before it could be used.
 *
 * The seeding lives here so there is one answer to "what does a new gallery
 * look like", read by both.
 *
 * TWO THINGS CAN ANSWER IT, and which one depends on where the gallery came
 * from.
 *
 *   A PACKAGE, when a booking is accepted. A package IS the gallery, so it
 *   carries the shape itself rather than pointing somewhere else for it. It
 *   used to point at a template through `gallery_template_id`, which no
 *   interface ever set — so no accepted booking has ever opened a gallery in
 *   a shape anybody chose.
 *
 *   A TEMPLATE, when a studio makes a gallery BY HAND off a booking with no
 *   offer behind it, which is most of what a studio does before it has
 *   written any packages. A template is a shape kept off a finished gallery
 *   by `saveGalleryAsTemplate`, and it is still the right thing for that.
 *
 * No 'use server': this is called from server actions, not from a form. The
 * caller has already established who is asking and passes the studio down,
 * so nothing here is a trust boundary of its own — it is given a studio id
 * and refuses to look outside it.
 */

import { weave as db } from '@/weave/db';
import type { GalleryDesign } from './shape';

/**
 * The shape a gallery is born in. The same six facts whether a package or a
 * template said them, so one function writes the row either way.
 */
export type Seed = {
  may_download: boolean;
  price_list_id: string | null;
  gallery_theme: GalleryDesign['theme'];
  gallery_font: GalleryDesign['font'];
  gallery_grid: GalleryDesign['grid'];
  cover_style: GalleryDesign['coverStyle'];
};

/** A template says the same six, and names its sections as well. */
export type TemplateSeed = Seed & {
  sections: { name: string; position: number; visible_to_clients: boolean }[];
};

const SEED_SELECT = 'may_download, price_list_id, gallery_theme, gallery_font, '
  + 'gallery_grid, cover_style';

/**
 * Scoped to the studio, every time. A package id arriving from a booking is
 * an id somebody could have typed.
 */
export async function seedFromPackage(
  studioId: string,
  packageId: string | null | undefined,
): Promise<Seed | null> {
  if (!packageId) return null;
  const { data, error } = await db.from('packages')
    .select(SEED_SELECT)
    .eq('id', packageId).eq('studio_id', studioId).maybeSingle();
  if (error || !data) return null;
  return data as unknown as Seed;
}

/** Scoped the same way, for the same reason. */
export async function readTemplate(
  studioId: string,
  templateId: string | null | undefined,
): Promise<TemplateSeed | null> {
  if (!templateId) return null;
  const { data, error } = await db.from('gallery_templates')
    .select(`${SEED_SELECT}, sections:gallery_template_sections(name, position, visible_to_clients)`)
    .eq('id', templateId).eq('studio_id', studioId).maybeSingle();
  if (error || !data) return null;
  return data as unknown as TemplateSeed;
}

/** Package appearance seeds booking galleries. Templates still seed galleries made by hand. */
export async function readPackageSeed(studioId: string, packageId: string | null): Promise<TemplateSeed | null> {
  if (!packageId) return null;
  const { data, error } = await db.from('packages')
    .select('may_download, price_list_id, gallery_theme, gallery_font, gallery_grid, cover_style')
    .eq('studio_id', studioId).eq('id', packageId).maybeSingle();
  if (error && error.code !== '42703') throw error;
  return data ? { ...(data as Omit<TemplateSeed, 'sections'>), sections: [] } : null;
}

/** The same defaults a gallery has always had when nothing was chosen. */
export function designFrom(seed: Seed | null) {
  return {
    may_download: seed?.may_download ?? true,
    price_list_id: seed?.price_list_id ?? null,
    gallery_theme: seed?.gallery_theme ?? 'paper',
    gallery_font: seed?.gallery_font ?? 'modern',
    gallery_grid: seed?.gallery_grid ?? 'story',
    cover_style: seed?.cover_style ?? 'single',
  };
}

/**
 * Always at least one section. A gallery with none cannot be filled, so a
 * template that names none means one plain section rather than nothing.
 *
 * A PACKAGE NAMES NO SECTIONS YET. When it does they are seeded from here
 * too, and this stays the fallback for a gallery born against neither.
 */
export function sectionsFrom(template?: TemplateSeed | null) {
  return template?.sections?.length
    ? [...template.sections].sort((a, b) => a.position - b.position)
    : [{ name: 'Gallery', position: 0, visible_to_clients: true }];
}

/**
 * Writes the sections for a gallery that has just been inserted.
 *
 * Returns them in order, because the caller usually wants the first one to
 * put files into.
 */
export async function writeSections(input: {
  studioId: string;
  galleryId: string;
  template?: TemplateSeed | null;
}): Promise<{ id: string; position: number }[]> {
  const { data, error } = await db
    .from('gallery_sections')
    .insert(sectionsFrom(input.template).map((section) => ({
      studio_id: input.studioId,
      gallery_id: input.galleryId,
      name: section.name,
      position: section.position,
      visible_to_clients: section.visible_to_clients,
    })))
    .select('id, position')
    .order('position', { ascending: true });

  if (error) {
    console.error('Failed to make the gallery sections:', error);
    return [];
  }
  return (data ?? []) as { id: string; position: number }[];
}
