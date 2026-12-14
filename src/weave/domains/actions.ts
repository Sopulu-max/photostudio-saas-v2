'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { canManagePeople, type SystemRole } from '@/weave/team/shape';
import type {
  BusinessCapability, ServiceDomain, DomainReadings, DomainStatus, ServiceCategory,
} from './shape';

/**
 * Service domains, service categories and capabilities: reads are open to
 * any operator, changes are owner/administrator work in Business
 * Configuration — enforced here, on the server, the same guard the rest of
 * Organisation Settings uses.
 *
 * Classifying a package or a product is NOT configuration work, though. A
 * package is edited by any operator today, and which domains it stands in
 * is a fact about the package, so classification follows the host module's
 * guard (signed in, studio-scoped), not the settings guard.
 */

function requireDomainManager(role: string): void {
  if (!canManagePeople(role as SystemRole)) throw new Error('Not permitted');
}

const clean = (value: string | null | undefined): string | null => value?.trim() || null;

async function recordEvent(
  studioId: string, actorId: string, subjectType: string, subjectId: string,
  action: string, payload: Record<string, unknown>,
): Promise<void> {
  await db.from('events').insert({
    studio_id: studioId, subject_type: subjectType, subject_id: subjectId,
    action, actor_id: actorId, payload,
  });
}

function nameTaken(error: { code?: string } | null): boolean {
  return error?.code === '23505';
}

/* ---- Domains --------------------------------------------------------------- */

type DomainRow = {
  id: string; name: string; description: string | null; status: DomainStatus;
};

export async function domains(): Promise<ServiceDomain[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const [domainRows, categoryRows, packageRows, productRows] = await Promise.all([
    db.from('service_domains')
      .select('id, name, description, status')
      .eq('studio_id', who.studioId)
      .order('created_at', { ascending: true }),
    db.from('service_categories')
      .select('domain_id').eq('studio_id', who.studioId),
    db.from('package_domains')
      .select('domain_id').eq('studio_id', who.studioId),
    db.from('product_domains')
      .select('domain_id').eq('studio_id', who.studioId),
  ]);

  if (domainRows.error) {
    console.error('Failed to read service domains:', domainRows.error);
    return [];
  }

  const countBy = (rows: { domain_id: string }[] | null | undefined) => {
    const counts = new Map<string, number>();
    for (const row of rows ?? []) counts.set(row.domain_id, (counts.get(row.domain_id) ?? 0) + 1);
    return counts;
  };
  const categories = countBy(categoryRows.data as { domain_id: string }[] | null);
  const packages = countBy(packageRows.data as { domain_id: string }[] | null);
  const products = countBy(productRows.data as { domain_id: string }[] | null);

  return ((domainRows.data ?? []) as unknown as DomainRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    categoryCount: categories.get(row.id) ?? 0,
    packageCount: packages.get(row.id) ?? 0,
    productCount: products.get(row.id) ?? 0,
  }));
}

export async function domainReadings(): Promise<DomainReadings> {
  const who = await whoIsAsking();
  const empty: DomainReadings = {
    activeDomains: 0, totalDomains: 0, activeCategories: 0,
    packagesClassified: 0, packagesTotal: 0, capabilities: 0,
  };
  if (!who) return empty;

  const [domainRows, categoryRows, packageRows, packageCount, capabilityCount] = await Promise.all([
    db.from('service_domains').select('id, status').eq('studio_id', who.studioId),
    db.from('service_categories').select('domain_id, status').eq('studio_id', who.studioId),
    db.from('package_domains').select('package_id').eq('studio_id', who.studioId),
    db.from('packages').select('id', { count: 'exact', head: true }).eq('studio_id', who.studioId),
    db.from('business_capabilities').select('id', { count: 'exact', head: true }).eq('studio_id', who.studioId),
  ]);

  const domainList = (domainRows.data ?? []) as unknown as { id: string; status: DomainStatus }[];
  const activeDomainIds = new Set(domainList.filter((d) => d.status === 'active').map((d) => d.id));
  const categoryList = (categoryRows.data ?? []) as unknown as { domain_id: string; status: DomainStatus }[];

  return {
    activeDomains: activeDomainIds.size,
    totalDomains: domainList.length,
    activeCategories: categoryList.filter(
      (c) => c.status === 'active' && activeDomainIds.has(c.domain_id),
    ).length,
    packagesClassified: new Set(
      ((packageRows.data ?? []) as unknown as { package_id: string }[]).map((r) => r.package_id),
    ).size,
    packagesTotal: packageCount.count ?? 0,
    capabilities: capabilityCount.count ?? 0,
  };
}

export async function createDomain(input: {
  name: string; description?: string | null;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('A domain needs a name.');

  const { data, error } = await db.from('service_domains').insert({
    studio_id: who.studioId,
    name,
    description: clean(input.description),
  }).select('id').single();
  if (error || !data) {
    if (nameTaken(error)) throw new Error('A domain with that name already exists.');
    console.error('Could not create domain:', error);
    throw new Error('Could not create that domain.');
  }

  await recordEvent(who.studioId, who.personId, 'service_domain', data.id, 'created', { name });
  revalidatePath('/settings/configuration/domains');
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/capabilities');
  return { id: data.id };
}

export async function updateDomain(input: {
  id: string; name: string; description?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('A domain needs a name.');

  const { error } = await db.from('service_domains').update({
    name,
    description: clean(input.description),
    updated_at: new Date().toISOString(),
  }).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) {
    if (nameTaken(error)) throw new Error('A domain with that name already exists.');
    console.error('Could not save domain:', error);
    throw new Error('Could not save that domain.');
  }

  await recordEvent(who.studioId, who.personId, 'service_domain', input.id, 'amended', { name });
  revalidatePath('/settings/configuration/domains');
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/capabilities');
}

export async function setDomainStatus(input: {
  id: string; status: DomainStatus;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const { error } = await db.from('service_domains').update({
    status: input.status, updated_at: new Date().toISOString(),
  }).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that.');

  await recordEvent(
    who.studioId, who.personId, 'service_domain', input.id,
    input.status === 'inactive' ? 'deactivated' : 'activated', {},
  );
  revalidatePath('/settings/configuration/domains');
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/capabilities');
}

/* ---- Service categories ----------------------------------------------------- */

type CategoryRow = { id: string; domain_id: string; name: string; status: DomainStatus };

export async function serviceCategories(): Promise<ServiceCategory[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const [categoryRows, domainRows] = await Promise.all([
    db.from('service_categories')
      .select('id, domain_id, name, status')
      .eq('studio_id', who.studioId)
      .order('created_at', { ascending: true }),
    db.from('service_domains')
      .select('id, name').eq('studio_id', who.studioId),
  ]);
  if (categoryRows.error) {
    console.error('Failed to read service categories:', categoryRows.error);
    return [];
  }

  const names = new Map(
    ((domainRows.data ?? []) as unknown as { id: string; name: string }[]).map((d) => [d.id, d.name]),
  );
  return ((categoryRows.data ?? []) as unknown as CategoryRow[]).map((row) => ({
    id: row.id,
    domainId: row.domain_id,
    domainName: names.get(row.domain_id) ?? 'Unknown domain',
    name: row.name,
    status: row.status,
  }));
}

async function domainBelongsToStudio(studioId: string, domainId: string): Promise<boolean> {
  const { data } = await db.from('service_domains')
    .select('id').eq('id', domainId).eq('studio_id', studioId).maybeSingle();
  return Boolean(data);
}

export async function createServiceCategory(input: {
  domainId: string; name: string;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('A service category needs a name.');
  if (!(await domainBelongsToStudio(who.studioId, input.domainId))) {
    throw new Error('Select a domain in this organisation.');
  }

  const { data, error } = await db.from('service_categories').insert({
    studio_id: who.studioId,
    domain_id: input.domainId,
    name,
  }).select('id').single();
  if (error || !data) {
    if (nameTaken(error)) throw new Error('That domain already has a category with that name.');
    console.error('Could not create service category:', error);
    throw new Error('Could not create that service category.');
  }

  await recordEvent(who.studioId, who.personId, 'service_category', data.id, 'created', {
    name, domainId: input.domainId,
  });
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/domains');
  return { id: data.id };
}

export async function updateServiceCategory(input: {
  id: string; name: string;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('A service category needs a name.');

  const { error } = await db.from('service_categories').update({
    name, updated_at: new Date().toISOString(),
  }).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) {
    if (nameTaken(error)) throw new Error('That domain already has a category with that name.');
    console.error('Could not save service category:', error);
    throw new Error('Could not save that service category.');
  }

  await recordEvent(who.studioId, who.personId, 'service_category', input.id, 'amended', { name });
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/domains');
}

export async function setServiceCategoryStatus(input: {
  id: string; status: DomainStatus;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const { error } = await db.from('service_categories').update({
    status: input.status, updated_at: new Date().toISOString(),
  }).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that.');

  await recordEvent(
    who.studioId, who.personId, 'service_category', input.id,
    input.status === 'inactive' ? 'deactivated' : 'activated', {},
  );
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/domains');
}

export async function removeServiceCategory(input: { id: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  /* packages.service_category_id falls to null on delete — the package
   * keeps its domains and simply loses the finer grouping. */
  const { error } = await db.from('service_categories')
    .delete().eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not remove that service category.');

  await recordEvent(who.studioId, who.personId, 'service_category', input.id, 'removed', {});
  revalidatePath('/settings/configuration/categories');
  revalidatePath('/settings/configuration/domains');
  revalidatePath('/packages/[id]', 'page');
}

/* ---- Capabilities ------------------------------------------------------------ */

type CapabilityRow = { id: string; name: string; domain_id: string | null; status: DomainStatus };

export async function capabilities(): Promise<BusinessCapability[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const [capabilityRows, domainRows] = await Promise.all([
    db.from('business_capabilities')
      .select('id, name, domain_id, status')
      .eq('studio_id', who.studioId)
      .order('created_at', { ascending: true }),
    db.from('service_domains')
      .select('id, name').eq('studio_id', who.studioId),
  ]);
  if (capabilityRows.error) {
    console.error('Failed to read capabilities:', capabilityRows.error);
    return [];
  }

  const names = new Map(
    ((domainRows.data ?? []) as unknown as { id: string; name: string }[]).map((d) => [d.id, d.name]),
  );
  return ((capabilityRows.data ?? []) as unknown as CapabilityRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    domainId: row.domain_id,
    domainName: row.domain_id ? names.get(row.domain_id) ?? null : null,
    status: row.status,
  }));
}

export async function createCapability(input: {
  name: string; domainId?: string | null;
}): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('A capability needs a name.');
  const domainId = clean(input.domainId);
  if (domainId && !(await domainBelongsToStudio(who.studioId, domainId))) {
    throw new Error('Select a domain in this organisation.');
  }

  const { data, error } = await db.from('business_capabilities').insert({
    studio_id: who.studioId,
    domain_id: domainId,
    name,
  }).select('id').single();
  if (error || !data) {
    if (nameTaken(error)) throw new Error('A capability with that name already exists.');
    console.error('Could not create capability:', error);
    throw new Error('Could not create that capability.');
  }

  await recordEvent(who.studioId, who.personId, 'business_capability', data.id, 'created', {
    name, domainId,
  });
  revalidatePath('/settings/configuration/capabilities');
  revalidatePath('/settings/configuration/domains');
  return { id: data.id };
}

export async function updateCapability(input: {
  id: string; name: string; domainId?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('A capability needs a name.');
  const domainId = input.domainId === undefined ? undefined : clean(input.domainId);
  if (domainId && !(await domainBelongsToStudio(who.studioId, domainId))) {
    throw new Error('Select a domain in this organisation.');
  }

  const patch: Record<string, unknown> = { name, updated_at: new Date().toISOString() };
  if (domainId !== undefined) patch.domain_id = domainId;

  const { error } = await db.from('business_capabilities')
    .update(patch).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) {
    if (nameTaken(error)) throw new Error('A capability with that name already exists.');
    console.error('Could not save capability:', error);
    throw new Error('Could not save that capability.');
  }

  await recordEvent(who.studioId, who.personId, 'business_capability', input.id, 'amended', { name });
  revalidatePath('/settings/configuration/capabilities');
  revalidatePath('/settings/configuration/domains');
}

export async function setCapabilityStatus(input: {
  id: string; status: DomainStatus;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireDomainManager(who.systemRole);

  const { error } = await db.from('business_capabilities').update({
    status: input.status, updated_at: new Date().toISOString(),
  }).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that.');

  await recordEvent(
    who.studioId, who.personId, 'business_capability', input.id,
    input.status === 'inactive' ? 'deactivated' : 'activated', {},
  );
  revalidatePath('/settings/configuration/capabilities');
  revalidatePath('/settings/configuration/domains');
}

/* ---- Classification of packages and products ------------------------------------ */

async function studioDomainRows(studioId: string): Promise<{ id: string; name: string; status: DomainStatus }[]> {
  const { data } = await db.from('service_domains')
    .select('id, name, status').eq('studio_id', studioId);
  return (data ?? []) as unknown as { id: string; name: string; status: DomainStatus }[];
}

function checkedDomainIds(
  known: { id: string }[], requested: readonly string[],
): string[] {
  const owned = new Set(known.map((d) => d.id));
  const unique = [...new Set(requested)];
  if (unique.some((id) => !owned.has(id))) throw new Error('Select domains in this organisation.');
  return unique;
}

export async function setPackageClassification(input: {
  packageId: string;
  domainIds: string[];
  serviceCategoryId?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const { data: pack } = await db.from('packages')
    .select('id').eq('id', input.packageId).eq('studio_id', who.studioId).maybeSingle();
  if (!pack) throw new Error('That package is not in this organisation.');

  const domainIds = checkedDomainIds(await studioDomainRows(who.studioId), input.domainIds);

  const serviceCategoryId = clean(input.serviceCategoryId);
  if (serviceCategoryId) {
    const { data: category } = await db.from('service_categories')
      .select('id, domain_id').eq('id', serviceCategoryId).eq('studio_id', who.studioId).maybeSingle();
    if (!category) throw new Error('Select a service category in this organisation.');
    /* A categorized package stands in its category's domain by construction. */
    if (!domainIds.includes(category.domain_id)) domainIds.push(category.domain_id);
  }

  const { error: clearError } = await db.from('package_domains')
    .delete().eq('package_id', input.packageId).eq('studio_id', who.studioId);
  if (clearError) throw new Error('Could not save that classification.');

  if (domainIds.length > 0) {
    const { error } = await db.from('package_domains').insert(domainIds.map((domainId) => ({
      studio_id: who.studioId, package_id: input.packageId, domain_id: domainId,
    })));
    if (error) throw new Error('Could not save that classification.');
  }

  const { error: packError } = await db.from('packages')
    .update({ service_category_id: serviceCategoryId, updated_at: new Date().toISOString() })
    .eq('id', input.packageId).eq('studio_id', who.studioId);
  if (packError) throw new Error('Could not save that classification.');

  await recordEvent(who.studioId, who.personId, 'package', input.packageId, 'classified', {
    domainIds, serviceCategoryId,
  });
  revalidatePath('/packages');
  revalidatePath(`/packages/${input.packageId}`);
  revalidatePath('/settings/configuration/domains');
  revalidatePath('/settings/configuration/categories');
}

export async function setProductClassification(input: {
  productId: string;
  domainIds: string[];
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const { data: product } = await db.from('products')
    .select('id').eq('id', input.productId).eq('studio_id', who.studioId).maybeSingle();
  if (!product) throw new Error('That product is not in this organisation.');

  const domainIds = checkedDomainIds(await studioDomainRows(who.studioId), input.domainIds);

  const { error: clearError } = await db.from('product_domains')
    .delete().eq('product_id', input.productId).eq('studio_id', who.studioId);
  if (clearError) throw new Error('Could not save that classification.');

  if (domainIds.length > 0) {
    const { error } = await db.from('product_domains').insert(domainIds.map((domainId) => ({
      studio_id: who.studioId, product_id: input.productId, domain_id: domainId,
    })));
    if (error) throw new Error('Could not save that classification.');
  }

  await recordEvent(who.studioId, who.personId, 'product', input.productId, 'classified', { domainIds });
  revalidatePath('/store');
  revalidatePath('/settings/configuration/domains');
}

/**
 * Classify a booking: which of this organisation's domains it is for — one,
 * both, or none yet — and at most one service category. The same rule as
 * packages and products: a chosen category pulls its domain in. Correcting
 * a booking's classification later is ordinary booking work, so this guard
 * is signed-in, not the settings guard the domain rows themselves require.
 */
export async function setBookingClassification(input: {
  bookingId: string;
  domainIds: string[];
  serviceCategoryId?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const { data: booking } = await db.from('bookings')
    .select('id').eq('id', input.bookingId).eq('studio_id', who.studioId).maybeSingle();
  if (!booking) throw new Error('That booking is not in this organisation.');

  const domainIds = checkedDomainIds(await studioDomainRows(who.studioId), input.domainIds);

  const serviceCategoryId = clean(input.serviceCategoryId);
  if (serviceCategoryId) {
    const { data: category } = await db.from('service_categories')
      .select('id, domain_id').eq('id', serviceCategoryId).eq('studio_id', who.studioId).maybeSingle();
    if (!category) throw new Error('Select a service category in this organisation.');
    if (!domainIds.includes(category.domain_id)) domainIds.push(category.domain_id);
  }

  const { error: clearError } = await db.from('booking_domains')
    .delete().eq('booking_id', input.bookingId).eq('studio_id', who.studioId);
  if (clearError) throw new Error('Could not save that classification.');

  if (domainIds.length > 0) {
    const { error } = await db.from('booking_domains').insert(domainIds.map((domainId) => ({
      studio_id: who.studioId, booking_id: input.bookingId, domain_id: domainId,
    })));
    if (error) throw new Error('Could not save that classification.');
  }

  const { error: bookingError } = await db.from('bookings')
    .update({ service_category_id: serviceCategoryId, updated_at: new Date().toISOString() })
    .eq('id', input.bookingId).eq('studio_id', who.studioId);
  if (bookingError) throw new Error('Could not save that classification.');

  await recordEvent(who.studioId, who.personId, 'booking', input.bookingId, 'classified', {
    domainIds, serviceCategoryId,
  });
  revalidatePath('/bookings');
  revalidatePath(`/bookings/${input.bookingId}`);
  revalidatePath('/dashboard');
}

/* ---- Reads for host pages -------------------------------------------------------- */

export async function packageClassification(packageId: string): Promise<{
  domainIds: string[]; serviceCategoryId: string | null;
}> {
  const who = await whoIsAsking();
  if (!who) return { domainIds: [], serviceCategoryId: null };

  const [links, pack] = await Promise.all([
    db.from('package_domains').select('domain_id')
      .eq('studio_id', who.studioId).eq('package_id', packageId),
    db.from('packages').select('service_category_id')
      .eq('id', packageId).eq('studio_id', who.studioId).maybeSingle(),
  ]);
  return {
    domainIds: ((links.data ?? []) as unknown as { domain_id: string }[]).map((r) => r.domain_id),
    serviceCategoryId: (pack.data as { service_category_id: string | null } | null)?.service_category_id ?? null,
  };
}

/** Package id to the names of every domain it stands in — the packages shelf, in the studio's own words. */
export async function packageDomainNames(): Promise<Record<string, string[]>> {
  const who = await whoIsAsking();
  if (!who) return {};

  const [links, domainList] = await Promise.all([
    db.from('package_domains').select('package_id, domain_id').eq('studio_id', who.studioId),
    studioDomainRows(who.studioId),
  ]);
  const names = new Map(domainList.map((d) => [d.id, d.name]));
  const out: Record<string, string[]> = {};
  for (const row of (links.data ?? []) as unknown as { package_id: string; domain_id: string }[]) {
    const name = names.get(row.domain_id);
    if (!name) continue;
    (out[row.package_id] ??= []).push(name);
  }
  return out;
}

/** Product id to its domain ids — the store's product rows. */
export async function productDomainIds(): Promise<Record<string, string[]>> {
  const who = await whoIsAsking();
  if (!who) return {};

  const { data } = await db.from('product_domains')
    .select('product_id, domain_id').eq('studio_id', who.studioId);
  const out: Record<string, string[]> = {};
  for (const row of (data ?? []) as unknown as { product_id: string; domain_id: string }[]) {
    (out[row.product_id] ??= []).push(row.domain_id);
  }
  return out;
}
