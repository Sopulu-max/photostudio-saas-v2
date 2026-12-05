'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import type { GalleryDesign } from '@/weave/galleries/shape';
import type { Package } from './shape';

/* One literal, deliberately: split with `+` and the typed client stops being
 * able to parse it, falling back to GenericStringError for every row. */
const SELECT = 'id, name, about, price, currency, gallery_on_acceptance, gallery_theme, gallery_font, gallery_grid, cover_style, may_download, price_list_id, published_at, position';

type Row = {
  id: string; name: string; about: string | null; price: number | null;
  currency: string;
  gallery_on_acceptance: boolean;
  gallery_theme: GalleryDesign['theme']; gallery_font: GalleryDesign['font'];
  gallery_grid: GalleryDesign['grid']; cover_style: GalleryDesign['coverStyle'];
  may_download: boolean; price_list_id: string | null;
  published_at: string | null; position: number;
};

function shape(r: Row): Package {
  return {
    id: r.id,
    name: r.name,
    about: r.about,
    price: r.price,
    currency: r.currency,
    galleryOnAcceptance: r.gallery_on_acceptance,
    design: {
      theme: r.gallery_theme, font: r.gallery_font,
      grid: r.gallery_grid, coverStyle: r.cover_style,
    },
    priceListId: r.price_list_id,
    mayDownload: r.may_download,
    publishedAt: r.published_at,
    position: r.position,
  };
}

/**
 * One package, read as one.
 *
 * Its two pages used to call `packages()` and `.find()` the id out of the
 * result — a studio with forty packages fetched forty to show one, and the
 * page could not start anything else until all forty had come back. Each
 * round trip to the database costs between a quarter and a whole second from
 * where this runs, so the chain is the cost, not the rows.
 */
export async function onePackage(packageId: string): Promise<Package | null> {
  const who = await whoIsAsking();
  if (!who) return null;
  const { data, error } = await db.from('packages').select(SELECT)
    .eq('id', packageId).eq('studio_id', who.studioId).maybeSingle();
  if (error) {
    console.error('Failed to read that package:', error);
    return null;
  }
  return data ? shape(data as Row) : null;
}

export async function packages(): Promise<Package[]> {
  const who = await whoIsAsking();
  if (!who) return [];
  const { data, error } = await db.from('packages').select(SELECT)
    .eq('studio_id', who.studioId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) {
    console.error('Failed to read the packages:', error);
    return [];
  }
  return ((data ?? []) as Row[]).map(shape);
}

/**
 * What somebody at a studio's public address may choose from.
 *
 * Published only. A package being worked on is not an offer, and a client
 * should never be able to book something the studio has not finished saying.
 */
export async function packagesOffered(slug: string): Promise<Package[]> {
  const { data: studio } = await db.from('studios').select('id').eq('slug', slug).maybeSingle();
  if (!studio) return [];
  const { data } = await db.from('packages').select(SELECT)
    .eq('studio_id', studio.id)
    .not('published_at', 'is', null)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  return ((data ?? []) as Row[]).map(shape);
}

export async function addPackage(input: {
  name: string;
  about?: string;
  price?: number | null;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const name = input.name.trim();
  if (!name) throw new Error('A package needs a name');

  /* No picture count is taken here. A package promises what it is made of;
   * the slots are dropped in afterwards and counted off the layout. */
  const price = input.price ?? null;
  if (price !== null && (!Number.isFinite(price) || price < 0)) {
    throw new Error('That price is not a price');
  }

  const { count } = await db.from('packages')
    .select('id', { count: 'exact', head: true }).eq('studio_id', who.studioId);

  const { data, error } = await db.from('packages').insert({
    studio_id: who.studioId,
    name,
    about: input.about?.trim() || null,
    price,
    position: count ?? 0,
  }).select('id').single();

  if (error || !data) {
    console.error('Could not add that package:', error);
    throw new Error('Could not add that package');
  }

  revalidatePath('/packages');
  return { id: data.id };
}

export async function amendPackage(input: {
  packageId: string;
  name?: string;
  about?: string | null;
  price?: number | null;
  galleryOnAcceptance?: boolean;
  /** The gallery's fulfillment defaults. */
  design?: Partial<GalleryDesign>;
  mayDownload?: boolean;
  priceListId?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error('A package needs a name');
    patch.name = name;
  }
  if (input.about !== undefined) patch.about = input.about?.trim() || null;
  if (input.price !== undefined) patch.price = input.price;
  if (input.galleryOnAcceptance !== undefined) patch.gallery_on_acceptance = input.galleryOnAcceptance;

  if (input.design?.theme !== undefined) patch.gallery_theme = input.design.theme;
  if (input.design?.font !== undefined) patch.gallery_font = input.design.font;
  if (input.design?.grid !== undefined) patch.gallery_grid = input.design.grid;
  if (input.design?.coverStyle !== undefined) patch.cover_style = input.design.coverStyle;
  if (input.mayDownload !== undefined) patch.may_download = input.mayDownload;

  /*
   * Checked against this studio's own price lists before it is written. The
   * id arrives from a form, and the database would accept another studio's
   * perfectly happily — a foreign key does not know about tenancy.
   */
  if (input.priceListId !== undefined) {
    if (input.priceListId) {
      const { data: mine } = await db.from('price_lists')
        .select('id').eq('id', input.priceListId)
        .eq('studio_id', who.studioId).maybeSingle();
      if (!mine) throw new Error('That price list is not in this studio');
    }
    patch.price_list_id = input.priceListId;
  }

  if (Object.keys(patch).length === 0) return;

  const { error } = await db.from('packages').update(patch)
    .eq('id', input.packageId).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not change that package');

  revalidatePath('/packages');
  revalidatePath('/packages/[id]', 'page');
  revalidatePath('/packages/[id]/edit', 'page');
  revalidatePath('/s/[slug]/[packageId]', 'page');
}

/**
 * Offer it, or stop offering it.
 *
 * Changing a package never reaches backwards into bookings that already took
 * it: what was promised was copied onto the gallery when the booking was
 * accepted, and that is history.
 */
export async function setPackageOffered(input: {
  packageId: string; offered: boolean;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const { error } = await db.from('packages')
    .update({ published_at: input.offered ? new Date().toISOString() : null })
    .eq('id', input.packageId).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  revalidatePath('/packages');
  revalidatePath(`/packages/${input.packageId}`);
  revalidatePath(`/packages/${input.packageId}/edit`);
  revalidatePath('/s/[slug]', 'page');
  revalidatePath('/s/[slug]/[packageId]', 'page');
}

export async function removePackage(input: { packageId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  /*
   * Bookings that took it keep their own copy of the promise, so deleting the
   * package cannot change what anybody was told. The reference falls to null
   * and the gallery keeps its number.
   */
  const { error } = await db.from('packages').delete()
    .eq('id', input.packageId).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not remove that package');

  revalidatePath('/packages');
}
