'use server';

import { randomUUID } from 'crypto';
import { revalidatePath } from 'next/cache';
import { refreshGallery } from '@/weave/galleries/revalidate';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { readDeliverables } from '@/weave/deliverables/queries';
import {
  assertVisitorCanUseGalleryFile, visitorCanAccessGallery, visitorPersonForGallery, type GalleryVisitorGate,
} from '@/weave/galleries/actions';
import type { BasketLine, Order, PriceList, ProductKind, ShownAs, Size } from './shape';
import { storeAcceptsFile } from './shape';

/** Both measurements or neither — the table enforces it, this honours it. */
function asSize(w: number | null, h: number | null): Size | null {
  return w !== null && h !== null ? { widthMm: w, heightMm: h } : null;
}

type ProductIdentity = { name: string; kind: ProductKind };
type PrintDetails = { shown_as: ShownAs | null; width_mm: number | null; height_mm: number | null };
type Linked<T> = T & { deliverable: (T & { studio_id: string }) | null };
type PriceListRow = {
  id: string; name: string; is_default: boolean;
  products: (Linked<ProductIdentity & PrintDetails> & {
    id: string; deliverable_id: string | null; price: number; currency: string; position: number;
    variants: { id: string; name: string; price_delta: number; position: number;
      width_mm: number | null; height_mm: number | null }[];
  })[];
};

const PRICE_LIST_SELECT = 'id, name, is_default, products(id, deliverable_id, name, kind, price, currency, position, shown_as, width_mm, height_mm, deliverable:deliverables(studio_id, name, kind, shown_as, width_mm, height_mm), variants:product_variants(id, name, price_delta, position, width_mm, height_mm))';

function linkedProduct<T>(row: Linked<T>, studioId: string) {
  return row.deliverable?.studio_id === studioId ? row.deliverable : null;
}

function shapePriceList(list: PriceListRow, studioId: string): PriceList {
  return {
    id: list.id,
    name: list.name,
    isDefault: list.is_default,
    products: list.products.sort((a, b) => a.position - b.position).map((product) => {
      const linked = linkedProduct<ProductIdentity & PrintDetails>(product, studioId);
      const details = linked ?? product;
      return {
        id: product.id, name: details.name, kind: details.kind, price: product.price,
        currency: product.currency, position: product.position,
        deliverableId: linked ? product.deliverable_id : null,
        shownAs: details.shown_as,
        size: asSize(details.width_mm, details.height_mm),
        variants: product.variants.sort((a, b) => a.position - b.position).map((variant) => ({
          id: variant.id, name: variant.name, priceDelta: variant.price_delta, position: variant.position,
          size: asSize(variant.width_mm, variant.height_mm),
        })),
      };
    }),
  };
}

/* ------------------------------------------------------------ the studio's */

export async function priceLists(): Promise<PriceList[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db
    .from('price_lists')
    .select(PRICE_LIST_SELECT)
    .eq('studio_id', who.studioId)
    .eq('products.studio_id', who.studioId)
    .eq('products.variants.studio_id', who.studioId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to read the price lists:', error);
    throw new Error('Could not read what is for sale');
  }

  return (data as unknown as PriceListRow[]).map((list) => shapePriceList(list, who.studioId));
}

export async function addPriceList(input: { name: string }): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  const name = input.name.trim();
  if (!name) throw new Error('A price list needs a name');

  const { data, error } = await db
    .from('price_lists')
    .insert({ studio_id: who.studioId, name })
    .select('id')
    .single();

  if (error) throw new Error('Could not make that price list');
  revalidatePath('/store');
  return { id: data.id };
}

/** Choose the catalogue shown by the studio's independent public store. */
export async function setPublicPriceList(input: { priceListId: string | null }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (input.priceListId) {
    const { data } = await db.from('price_lists').select('id').eq('id', input.priceListId)
      .eq('studio_id', who.studioId).maybeSingle();
    if (!data) throw new Error('Choose a price list from this studio');
  }
  const { error: clearError } = await db.from('price_lists').update({ is_default: false })
    .eq('studio_id', who.studioId);
  if (clearError) throw new Error('Could not change the public store');
  if (input.priceListId) {
    const { error } = await db.from('price_lists').update({ is_default: true })
      .eq('id', input.priceListId).eq('studio_id', who.studioId);
    if (error) throw new Error('Could not change the public store');
  }
  revalidatePath('/store');
  revalidatePath('/orders');
}

export async function addProduct(input: {
  priceListId: string;
  deliverableId: string;
  price: number;
  currency?: string;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  if (!Number.isFinite(input.price) || input.price < 0) throw new Error('That price is not a price');

  const [{ data: list }, [product], { count }] = await Promise.all([
    db.from('price_lists').select('id').eq('id', input.priceListId)
      .eq('studio_id', who.studioId).maybeSingle(),
    readDeliverables(who.studioId, [input.deliverableId]),
    db.from('products').select('id', { count: 'exact', head: true })
      .eq('price_list_id', input.priceListId).eq('studio_id', who.studioId),
  ]);
  if (!list) throw new Error('That price list is not in this studio');
  if (!product) throw new Error('Choose a deliverable from this studio');

  const { error } = await db.from('products').insert({
    studio_id: who.studioId,
    price_list_id: input.priceListId,
    deliverable_id: product.id,
    name: product.name,
    kind: product.kind,
    price: Math.round(input.price),
    currency: input.currency ?? 'NGN',
    position: count ?? 0,
  });

  if (error) {
    console.error('Failed to add the product:', error);
    throw new Error('Could not add that');
  }
  revalidatePath('/store');
}

export async function removeProduct(input: { productId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  await db.from('products').delete()
    .eq('id', input.productId).eq('studio_id', who.studioId);
  revalidatePath('/store');
}

/** Add a sellable expression of one product, with a delta from its base price. */
export async function addProductVariant(input: {
  productId: string; name: string; priceDelta: number; size?: Size | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  const name = input.name.trim();
  if (!name) throw new Error('A variant needs a name');
  if (!Number.isSafeInteger(input.priceDelta)) throw new Error('Enter a valid price adjustment');
  if (input.size && [input.size.widthMm, input.size.heightMm].some((value) => !Number.isInteger(value) || value < 10 || value > 10000)) {
    throw new Error('Enter both dimensions in whole millimetres from 10 to 10,000');
  }
  const [{ data: product }, { count }] = await Promise.all([
    db.from('products').select('id, price').eq('id', input.productId).eq('studio_id', who.studioId).maybeSingle(),
    db.from('product_variants').select('id', { count: 'exact', head: true }).eq('product_id', input.productId).eq('studio_id', who.studioId),
  ]);
  if (!product) throw new Error('That product is not in this studio');
  if (product.price + input.priceDelta < 0) throw new Error('The option price must be zero or greater');
  const { error } = await db.from('product_variants').insert({
    studio_id: who.studioId, product_id: input.productId, name,
    price_delta: input.priceDelta, position: count ?? 0,
    width_mm: input.size?.widthMm ?? null, height_mm: input.size?.heightMm ?? null,
  });
  if (error) throw new Error('Could not add that variant');
  revalidatePath('/store');
}

export async function removeProductVariant(input: { variantId: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  await db.from('product_variants').delete().eq('id', input.variantId).eq('studio_id', who.studioId);
  revalidatePath('/store');
}

/** Point a gallery at a price list, or take the shop out of it. */
export async function sellFrom(input: {
  galleryId: string; bookingId?: string | null; priceListId: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (input.priceListId) {
    const { data: list } = await db.from('price_lists').select('id').eq('studio_id', who.studioId)
      .eq('id', input.priceListId).maybeSingle();
    if (!list) throw new Error('Choose a price list from this studio');
  }

  const { error } = await db
    .from('galleries')
    .update({ price_list_id: input.priceListId })
    .eq('id', input.galleryId)
    .eq('studio_id', who.studioId);

  if (error) throw new Error('Could not change that');
  refreshGallery(input.galleryId, input.bookingId);
}

/* ------------------------------------------------------------- the client's */

/** What is for sale in this gallery, read by token and with no session. */
export async function whatIsForSale(token: string): Promise<PriceList | null> {
  const { data: gallery } = await db
    .from('galleries')
    .select('id, studio_id, price_list_id, token, shared_at, expires_on, access_mode, access_code_hash')
    .eq('token', token)
    .maybeSingle();

  if (!gallery || !gallery.price_list_id || !await visitorCanAccessGallery(gallery as GalleryVisitorGate)) {
    return null;
  }

  const { data, error } = await db
    .from('price_lists')
    .select(PRICE_LIST_SELECT)
    .eq('id', gallery.price_list_id)
    .eq('studio_id', gallery.studio_id)
    .eq('products.studio_id', gallery.studio_id)
    .eq('products.variants.studio_id', gallery.studio_id)
    .maybeSingle();

  if (error || !data) return null;

  return shapePriceList(data as unknown as PriceListRow, gallery.studio_id);
}

/** The catalogue selected for a studio's public store, independent of galleries. */
export async function publicStoreForSlug(slug: string): Promise<{
  studioId: string; studioName: string; slug: string; list: PriceList | null;
} | null> {
  const { data: studio } = await db.from('studios').select('id, name, slug').eq('slug', slug).maybeSingle();
  if (!studio) return null;
  const { data, error } = await db.from('price_lists').select(PRICE_LIST_SELECT)
    .eq('studio_id', studio.id).eq('is_default', true)
    .eq('products.studio_id', studio.id).eq('products.variants.studio_id', studio.id)
    .maybeSingle();
  if (error) return null;
  const list = data ? shapePriceList(data as unknown as PriceListRow, studio.id) : null;
  if (list) list.products = list.products.filter((product) => product.kind === 'physical');
  return { studioId: studio.id, studioName: studio.name, slug: studio.slug, list };
}

/** Prepare a private upload for a public customer ordering a print by itself. */
export async function preparePublicPrintUpload(input: {
  slug: string; name: string;
}): Promise<{ path: string; token: string }> {
  const storefront = await publicStoreForSlug(input.slug);
  if (!storefront?.list?.products.length) throw new Error('This print store is not available');
  const safeName = input.name.replace(/[^\w.\-]+/g, '_').slice(-120) || 'print-image';
  const path = `${storefront.studioId}/print-orders/${randomUUID()}-${safeName}`;
  const { data, error } = await db.storage.from('weave-files').createSignedUploadUrl(path);
  if (error || !data) throw new Error('Could not prepare the image upload');
  return { path: data.path, token: data.token };
}

/** Record a successfully uploaded customer image as a studio file. */
export async function finishPublicPrintUpload(input: {
  slug: string; path: string; name: string;
}): Promise<{ id: string; name: string }> {
  const storefront = await publicStoreForSlug(input.slug);
  if (!storefront?.list?.products.length || !input.path.startsWith(`${storefront.studioId}/print-orders/`)) {
    throw new Error('That upload is not part of this print store');
  }
  const { data: object, error: storageError } = await db.storage.from('weave-files').info(input.path);
  const type = object?.contentType ?? object?.metadata?.mimetype ?? '';
  const bytes = object?.size ?? object?.metadata?.size ?? 0;
  if (storageError || !object || !type.startsWith('image/') || bytes > 100 * 1024 * 1024) {
    throw new Error('Upload a print-ready image under 100 MB');
  }
  const name = input.name.trim().slice(0, 200) || 'Customer image';
  const { data, error } = await db.from('files').insert({
    studio_id: storefront.studioId, booking_id: null, storage_path: input.path,
    name, mime_type: type, size_bytes: bytes, added_by: null,
  }).select('id').single();
  if (error || !data) throw new Error('Could not record the uploaded image');
  return { id: data.id, name };
}

/** An order placed from the studio catalogue, with no gallery or booking. */
export async function placePublicStoreOrder(input: {
  slug: string; name: string; email: string; shipTo: string; note?: string;
  lines: BasketLine[];
}): Promise<{ id: string }> {
  if (!input.lines.length) throw new Error('Add a print to the order');
  const storefront = await publicStoreForSlug(input.slug);
  if (!storefront?.list?.products.length) throw new Error('This print store is not available');
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const shipTo = input.shipTo.trim();
  if (!name) throw new Error('Enter a name');
  if (!email.includes('@')) throw new Error('Enter a valid email');
  if (!shipTo) throw new Error('Enter a delivery address');

  const productIds = [...new Set(input.lines.map((line) => line.productId))];
  const fileIds = [...new Set(input.lines.map((line) => line.fileId).filter((id): id is string => !!id))];
  if (fileIds.length !== 1 || input.lines.some((line) => !line.fileId)) {
    throw new Error('Choose one image for the print order');
  }
  const [{ data: products }, { data: files }] = await Promise.all([
    db.from('products').select('id, name, kind, price, currency, deliverable:deliverables(studio_id, name, kind), variants:product_variants(id, name, price_delta)')
      .eq('studio_id', storefront.studioId).eq('price_list_id', storefront.list.id).in('id', productIds)
      .eq('variants.studio_id', storefront.studioId),
    db.from('files').select('id, mime_type, storage_path').eq('studio_id', storefront.studioId).in('id', fileIds),
  ]);
  const byId = new Map((products ?? []).map((product) => [product.id, product]));
  const file = files?.[0];
  const pathPrefix = `${storefront.studioId}/print-orders/`;
  if (!file || !file.storage_path.startsWith(pathPrefix) || !storeAcceptsFile('physical', file.mime_type)) {
    throw new Error('Choose a valid image uploaded for this print store');
  }
  const lines = input.lines.flatMap((line) => {
    const product = byId.get(line.productId);
    if (!product || product.kind !== 'physical' || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 100) return [];
    const variants = (product.variants ?? []) as { id: string; name: string; price_delta: number }[];
    const variant = line.variantId ? variants.find((candidate) => candidate.id === line.variantId) : null;
    if (line.variantId && !variant) return [];
    const linked = linkedProduct<ProductIdentity>(product as unknown as Linked<ProductIdentity>, storefront.studioId);
    return [{ line, product, variant: variant ?? null, identity: linked ?? product }];
  });
  if (lines.length !== input.lines.length) throw new Error('One or more print options are no longer available');
  if (lines.some(({ product }) => product.currency !== lines[0].product.currency)) {
    throw new Error('Place a separate order for products in a different currency');
  }

  const { data: matches } = await db.from('people').select('id').eq('studio_id', storefront.studioId).eq('email', email).limit(2);
  let personId = matches?.length === 1 ? matches[0].id : null;
  if (!personId) {
    const { data: person, error } = await db.from('people').insert({ studio_id: storefront.studioId, name, email }).select('id').single();
    if (error || !person) throw new Error('Could not record the customer');
    personId = person.id;
  }
  const { data: order, error } = await db.from('orders').insert({
    studio_id: storefront.studioId, person_id: personId, ship_to: shipTo,
    note: input.note?.trim() || null, currency: lines[0].product.currency,
  }).select('id').single();
  if (error || !order) throw new Error('Could not place the print order');
  const { error: itemsError } = await db.from('order_items').insert(lines.map(({ line, product, variant, identity }) => ({
    studio_id: storefront.studioId, order_id: order.id, product_id: product.id,
    product_variant_id: variant?.id ?? null, file_id: line.fileId, name: identity.name,
    variant_name: variant?.name ?? null, kind: 'physical',
    unit_price: product.price + (variant?.price_delta ?? 0), quantity: line.quantity,
  })));
  if (itemsError) {
    await db.from('orders').delete().eq('id', order.id).eq('studio_id', storefront.studioId);
    throw new Error('Could not record the print order');
  }
  await db.from('events').insert({
    studio_id: storefront.studioId, subject_type: 'order', subject_id: order.id,
    action: 'placed', actor_id: personId, payload: { source: 'public_store', lines: lines.length },
  });
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  return { id: order.id };
}

/**
 * Place an order from a gallery.
 *
 * Every line's name and price are SNAPSHOT at this moment. Re-pricing the list
 * next season must not rewrite what somebody was charged today, and renaming a
 * product must not rewrite what their receipt said.
 */
export async function placeOrder(input: {
  token: string;
  email: string;
  name?: string;
  shipTo?: string;
  note?: string;
  code?: string;
  lines: BasketLine[];
}): Promise<{ id: string }> {
  if (input.lines.length === 0) throw new Error('No items in the order');

  const { data: gallery } = await db
    .from('galleries')
    .select('id, studio_id, booking_id, price_list_id, token, shared_at, expires_on, access_mode, access_code_hash')
    .eq('token', input.token)
    .maybeSingle();

  if (!gallery || !await visitorCanAccessGallery(gallery as GalleryVisitorGate)) {
    throw new Error('That gallery is not available');
  }
  if (!gallery.price_list_id) throw new Error('Nothing is for sale in this gallery');
  const fileIds = [...new Set(input.lines.flatMap((line) => line.fileId ? [line.fileId] : []))];
  await Promise.all(fileIds.map((fileId) => assertVisitorCanUseGalleryFile(gallery as GalleryVisitorGate, fileId)));

  const email = input.email.trim().toLowerCase();
  if (!email.includes('@')) throw new Error('An email is needed to send the order');

  // Only products from THIS gallery's list, priced as that list prices them.
  // Taking a price from the request would let anybody buy at any figure.
  const [{ data: products }, { data: files }] = await Promise.all([
    db.from('products')
      .select('id, name, kind, price, currency, deliverable:deliverables(studio_id, name, kind), variants:product_variants(id, name, price_delta)')
      .eq('studio_id', gallery.studio_id).eq('price_list_id', gallery.price_list_id)
      .eq('variants.studio_id', gallery.studio_id),
    fileIds.length ? db.from('files').select('id, mime_type').eq('studio_id', gallery.studio_id).in('id', fileIds) : { data: [] },
  ]);

  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const fileById = new Map((files ?? []).map((file) => [file.id, file]));
  const lines = input.lines.flatMap((line) => {
    const product = byId.get(line.productId);
    if (!product || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > 2_147_483_647) return [];
    const variants = (product.variants ?? []) as { id: string; name: string; price_delta: number }[];
    const variant = line.variantId ? variants.find((candidate) => candidate.id === line.variantId) ?? null : null;
    if ((line.variantId && !variant) || product.price + (variant?.price_delta ?? 0) < 0) return [];
    const identity = linkedProduct<ProductIdentity>(product as unknown as Linked<ProductIdentity>, gallery.studio_id) ?? product;
    const file = line.fileId ? fileById.get(line.fileId) : null;
    if (!file || !storeAcceptsFile(identity.kind, file.mime_type)) return [];
    return [{ line, product, variant, identity }];
  });

  if (lines.length !== input.lines.length) throw new Error('One or more order items are no longer available');
  if (lines.some(({ product }) => product.currency !== lines[0].product.currency)) {
    throw new Error('Place a separate order for products in a different currency');
  }

  const personId = await visitorPersonForGallery(
    gallery as GalleryVisitorGate & { studio_id: string }, email, input.name,
  );

  /*
   * The discount is worked out HERE, from the studio's own row, and never from
   * anything the basket said. A code is only ever a claim; what it is worth is
   * the studio's to decide.
   *
   * What it took off is stored ON THE ORDER, not left to be recomputed from the
   * code. Deleting or re-valuing a code next month must not rewrite what
   * somebody was charged today - the same rule the lines already follow.
   */
  const gross = lines.reduce(
    (n, { line, product, variant }) =>
      n + (product.price + (variant?.price_delta ?? 0)) * line.quantity,
    0,
  );

  let discountCode: string | null = null;
  let discountOff = 0;
  const claimed = input.code?.trim().toUpperCase();

  if (claimed) {
    const today = new Date().toLocaleDateString('en-CA');
    const { data: found } = await db
      .from('discounts')
      .select('id, code, kind, value, expires_on, max_uses, times_used')
      .eq('studio_id', gallery.studio_id)
      .eq('code', claimed)
      .maybeSingle();

    if (!found) throw new Error('That code is not one of ours');
    if (found.expires_on && found.expires_on < today) throw new Error('That code has expired');
    if (found.max_uses !== null && found.times_used >= found.max_uses) {
      throw new Error('That code has been used up');
    }

    const off = found.kind === 'percent'
      ? Math.round((gross * found.value) / 100)
      : found.value;
    discountOff = Math.min(off, gross);
    discountCode = found.code;
  }

  const { data: order, error: orderError } = await db
    .from('orders')
    .insert({
      studio_id: gallery.studio_id,
      gallery_id: gallery.id,
      booking_id: gallery.booking_id,
      person_id: personId,
      ship_to: input.shipTo?.trim() || null,
      note: input.note?.trim() || null,
      currency: lines[0].product.currency,
      discount_code: discountCode,
      discount_off: discountOff,
    })
    .select('id')
    .single();

  if (orderError) {
    console.error('Failed to place the order:', orderError);
    throw new Error('Could not take that order');
  }

  const { error: itemsError } = await db.from('order_items').insert(
    lines.map(({ line, product, variant, identity }) => ({
      studio_id: gallery.studio_id,
      order_id: order.id,
      product_id: product.id,
      product_variant_id: variant?.id ?? null,
      file_id: line.fileId,
      name: identity.name,
      variant_name: variant?.name ?? null,
      kind: identity.kind,
      unit_price: product.price + (variant?.price_delta ?? 0),
      quantity: line.quantity,
    })),
  );

  if (itemsError) {
    // The order without its lines is worse than no order: it would show as an
    // empty sale somebody has to guess at. Take it back out.
    await db.from('orders').delete().eq('id', order.id).eq('studio_id', gallery.studio_id);
    console.error('Failed to record the order lines:', itemsError);
    throw new Error('Could not take that order');
  }

  // Counted only once the order and its lines are both down, so an order that
  // failed halfway does not silently consume somebody's code.
  if (discountCode) {
    const { data: current } = await db
      .from('discounts').select('id, times_used')
      .eq('studio_id', gallery.studio_id).eq('code', discountCode).maybeSingle();
    if (current) {
      await db.from('discounts')
        .update({ times_used: current.times_used + 1 }).eq('id', current.id).eq('studio_id', gallery.studio_id);
    }
  }

  await db.from('events').insert({
    studio_id: gallery.studio_id,
    subject_type: 'order',
    subject_id: order.id,
    action: 'placed',
    actor_id: personId,
    payload: { gallery: gallery.id, lines: lines.length },
  });

  revalidatePath(`/g/${input.token}`);
  revalidatePath('/orders');
  revalidatePath('/dashboard');
  if (gallery.booking_id) revalidatePath(`/bookings/${gallery.booking_id}`);
  return { id: order.id };
}

/* ---------------------------------------------------------- back at the desk */

export async function ordersForJob(bookingId: string): Promise<Order[]> {
  const who = await whoIsAsking();
  if (!who) return [];
  return readOrders({ studioId: who.studioId, bookingId });
}

export async function allOrders(): Promise<Order[]> {
  const who = await whoIsAsking();
  if (!who) return [];
  return readOrders({ studioId: who.studioId });
}

async function readOrders(q: { studioId: string; bookingId?: string }): Promise<Order[]> {
  let query = db
    .from('orders')
    .select('id, gallery_id, booking_id, ship_to, note, currency, discount_code, discount_off, '
      + 'placed_at, paid_at, fulfilled_at, '
      + 'person:people(name, email), '
      + 'items:order_items(id, name, variant_name, kind, unit_price, quantity, file_id, file:files(name, storage_path))')
    .eq('studio_id', q.studioId)
    .order('placed_at', { ascending: false });

  if (q.bookingId) query = query.eq('booking_id', q.bookingId);

  const { data, error } = await query;
  if (error) {
    console.error('Failed to read the orders:', error);
    throw new Error('Could not read the orders');
  }

  const rows = (data ?? []) as unknown as {
    id: string; gallery_id: string | null; booking_id: string | null;
    ship_to: string | null; note: string | null; currency: string;
    discount_code: string | null; discount_off: number;
    placed_at: string; paid_at: string | null; fulfilled_at: string | null;
    person: { name: string; email: string | null } | null;
    items: {
      id: string; name: string; variant_name: string | null; kind: ProductKind; unit_price: number;
      quantity: number; file_id: string | null; file: { name: string; storage_path: string } | null;
    }[];
  }[];
  const paths = [...new Set(rows.flatMap((order) => order.items.flatMap((item) => item.file?.storage_path ? [item.file.storage_path] : [])))];
  const { data: signed } = paths.length
    ? await db.storage.from('weave-files').createSignedUrls(paths, 60 * 60)
    : { data: [] };
  const urlFor = new Map((signed ?? []).map((item) => [item.path, item.signedUrl]));

  return rows.map((o) => ({
    id: o.id,
    galleryId: o.gallery_id,
    bookingId: o.booking_id,
    who: o.person?.name ?? o.person?.email ?? null,
    email: o.person?.email ?? null,
    shipTo: o.ship_to,
    note: o.note,
    currency: o.currency,
    discountCode: o.discount_code,
    discountOff: o.discount_off ?? 0,
    placedAt: o.placed_at,
    paidAt: o.paid_at,
    fulfilledAt: o.fulfilled_at,
    lines: (o.items ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      variantName: i.variant_name,
      kind: i.kind,
      unitPrice: i.unit_price,
      quantity: i.quantity,
      fileId: i.file_id,
      fileName: i.file?.name ?? null,
      fileUrl: i.file?.storage_path ? urlFor.get(i.file.storage_path) ?? null : null,
    })),
  }));
}

/**
 * Mark an order paid or made.
 *
 * By hand, because no payment processor is wired - that was a deliberate
 * decision carried over, and manual settlement is how this studio already
 * works. When a processor arrives it sets the same column and nothing else
 * about this changes.
 */
export async function markOrder(input: {
  orderId: string;
  paid?: boolean;
  fulfilled?: boolean;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const patch: Record<string, string | null> = {};
  if (input.paid !== undefined) patch.paid_at = input.paid ? new Date().toISOString() : null;
  if (input.fulfilled !== undefined) {
    patch.fulfilled_at = input.fulfilled ? new Date().toISOString() : null;
  }
  if (Object.keys(patch).length === 0) return;

  const { data, error } = await db
    .from('orders')
    .update(patch)
    .eq('id', input.orderId)
    .eq('studio_id', who.studioId)
    .select('booking_id')
    .maybeSingle();

  if (error) {
    console.error('Failed to mark the order:', error);
    throw new Error('Could not record that');
  }

  await db.from('events').insert({
    studio_id: who.studioId,
    subject_type: 'order',
    subject_id: input.orderId,
    action: 'marked',
    actor_id: who.personId,
    payload: patch,
  });

  revalidatePath('/orders');
  revalidatePath('/dashboard');
  if (data?.booking_id) revalidatePath(`/bookings/${data.booking_id}`);
}
