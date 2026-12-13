'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { isInvoiceCurrency } from '@/weave/payments/shape';
import { amendMember } from '@/weave/team/actions';
import {
  canManagePeople, employmentStatusOf, SYSTEM_ROLES,
  type SystemRole,
} from '@/weave/team/shape';
import { DATE_FORMATS, TIME_FORMATS, type Organization, type OrganizationLocation, type OrgMember } from './shape';

/**
 * Organisation settings: identity, locations, branding, configuration,
 * members and roles.
 *
 * The organisation is the studios row every module already scopes to —
 * these actions complete it in place rather than maintaining a second
 * organisation record beside it. Reads are open to any operator;
 * changes are owner/administrator work, enforced here on the server.
 */

const ORG_SELECT =
  'id, name, slug, trading_name, legal_name, organization_type, '
  + 'description, official_email, phone, website, address, city, state, country, '
  + 'registration_number, tax_id, logo_path, secondary_logo_path, '
  + 'brand_primary_color, brand_secondary_color, brand_description, social_links, '
  + 'currency, timezone, date_format, time_format, '
  + 'default_working_days, default_start_time, default_end_time';

type OrgRow = {
  id: string; name: string; slug: string | null;
  trading_name: string | null; legal_name: string | null;
  organization_type: string | null;
  description: string | null; official_email: string | null; phone: string | null;
  website: string | null; address: string | null; city: string | null;
  state: string | null; country: string | null;
  registration_number: string | null; tax_id: string | null;
  logo_path: string | null; secondary_logo_path: string | null;
  brand_primary_color: string | null; brand_secondary_color: string | null;
  brand_description: string | null; social_links: Record<string, string> | null;
  currency: string | null; timezone: string | null;
  date_format: string | null; time_format: string | null;
  default_working_days: number[] | null;
  default_start_time: string | null; default_end_time: string | null;
};

function organizationOf(row: OrgRow): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    tradingName: row.trading_name,
    legalName: row.legal_name,
    organizationType: row.organization_type,
    description: row.description,
    officialEmail: row.official_email,
    phone: row.phone,
    website: row.website,
    address: row.address,
    city: row.city,
    state: row.state,
    country: row.country,
    registrationNumber: row.registration_number,
    taxId: row.tax_id,
    logoPath: row.logo_path,
    secondaryLogoPath: row.secondary_logo_path,
    brandPrimaryColor: row.brand_primary_color,
    brandSecondaryColor: row.brand_secondary_color,
    brandDescription: row.brand_description,
    socialLinks: row.social_links ?? {},
    currency: row.currency,
    timezone: row.timezone,
    dateFormat: row.date_format,
    timeFormat: row.time_format,
    defaultWorkingDays: row.default_working_days ?? [],
    defaultStartTime: row.default_start_time,
    defaultEndTime: row.default_end_time,
  };
}

export async function organization(): Promise<Organization | null> {
  const who = await whoIsAsking();
  if (!who) return null;

  const { data, error } = await db.from('studios')
    .select(ORG_SELECT)
    .eq('id', who.studioId)
    .maybeSingle();
  if (error) {
    console.error('Failed to read organisation:', error);
    return null;
  }
  return data ? organizationOf(data as unknown as OrgRow) : null;
}

function requireOrgManager(role: string): void {
  if (!canManagePeople(role as SystemRole)) throw new Error('Not permitted');
}

async function writeOrganization(
  studioId: string,
  actorId: string,
  patch: Record<string, unknown>,
  action: string,
): Promise<void> {
  const { error } = await db.from('studios')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', studioId);
  if (error) {
    console.error('Could not save organisation settings:', error);
    throw new Error('Could not save those settings');
  }
  await db.from('events').insert({
    studio_id: studioId, subject_type: 'studio', subject_id: studioId,
    action, actor_id: actorId, payload: { fields: Object.keys(patch) },
  });
  revalidatePath('/settings');
  revalidatePath('/');
}

const clean = (value: string | null | undefined): string | null => value?.trim() || null;

/** Identity fields, each clearable by saving it empty. */
export async function updateOrganizationProfile(input: {
  name?: string;
  tradingName?: string | null;
  legalName?: string | null;
  organizationType?: string | null;
  description?: string | null;
  officialEmail?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  registrationNumber?: string | null;
  taxId?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const patch: Record<string, string | null> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error('The organisation needs a name.');
    patch.name = name;
  }
  const fields: [string, string | null | undefined][] = [
    ['trading_name', input.tradingName],
    ['legal_name', input.legalName],
    ['organization_type', input.organizationType],
    ['description', input.description],
    ['official_email', input.officialEmail],
    ['phone', input.phone],
    ['website', input.website],
    ['address', input.address],
    ['city', input.city],
    ['state', input.state],
    ['country', input.country],
    ['registration_number', input.registrationNumber],
    ['tax_id', input.taxId],
  ];
  for (const [column, value] of fields) {
    if (value !== undefined) patch[column] = clean(value);
  }
  if (patch.official_email && !patch.official_email.includes('@')) {
    throw new Error('That is not an email address');
  }
  if (Object.keys(patch).length === 0) return;

  await writeOrganization(who.studioId, who.personId, patch, 'profile_updated');
}

export async function updateBusinessConfiguration(input: {
  currency?: string | null;
  timezone?: string | null;
  dateFormat?: string | null;
  timeFormat?: string | null;
  defaultWorkingDays?: number[] | null;
  defaultStartTime?: string | null;
  defaultEndTime?: string | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const patch: Record<string, unknown> = {};

  if (input.currency !== undefined) {
    const currency = input.currency?.trim().toUpperCase() || null;
    if (currency && !isInvoiceCurrency(currency)) throw new Error('Select a valid currency.');
    patch.currency = currency;
  }
  if (input.timezone !== undefined) {
    const timezone = input.timezone?.trim() || null;
    if (timezone && !Intl.supportedValuesOf('timeZone').includes(timezone)) {
      throw new Error('Select a valid timezone.');
    }
    patch.timezone = timezone;
  }
  if (input.dateFormat !== undefined) {
    const dateFormat = input.dateFormat?.trim() || null;
    if (dateFormat && !DATE_FORMATS.some((f) => f.value === dateFormat)) {
      throw new Error('Select a date format.');
    }
    patch.date_format = dateFormat;
  }
  if (input.timeFormat !== undefined) {
    const timeFormat = input.timeFormat?.trim() || null;
    if (timeFormat && !TIME_FORMATS.some((f) => f.value === timeFormat)) {
      throw new Error('Select a time format.');
    }
    patch.time_format = timeFormat;
  }
  if (input.defaultWorkingDays !== undefined) {
    const days = [...new Set(input.defaultWorkingDays ?? [])].sort((a, b) => a - b);
    if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      throw new Error('Select valid working days.');
    }
    patch.default_working_days = days.length > 0 ? days : null;
  }

  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  const start = input.defaultStartTime !== undefined ? clean(input.defaultStartTime) : undefined;
  const end = input.defaultEndTime !== undefined ? clean(input.defaultEndTime) : undefined;
  if (start !== undefined && start && !timeRe.test(start)) throw new Error('Enter a valid start time.');
  if (end !== undefined && end && !timeRe.test(end)) throw new Error('Enter a valid end time.');
  // Cross-check against stored values when only one side is being changed.
  let startTime = start ?? null;
  let endTime = end ?? null;
  if (start === undefined || end === undefined) {
    const current = await organization();
    startTime = start === undefined ? current?.defaultStartTime ?? null : start;
    endTime = end === undefined ? current?.defaultEndTime ?? null : end;
  }
  if (startTime && endTime && endTime <= startTime) throw new Error('End time must be after start time.');
  if (start !== undefined) patch.default_start_time = start;
  if (end !== undefined) patch.default_end_time = end;

  if (Object.keys(patch).length === 0) return;
  await writeOrganization(who.studioId, who.personId, patch, 'configuration_updated');
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export async function updateBranding(input: {
  brandPrimaryColor?: string | null;
  brandSecondaryColor?: string | null;
  brandDescription?: string | null;
  socialLinks?: Record<string, string> | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const patch: Record<string, unknown> = {};
  for (const [column, value] of [
    ['brand_primary_color', input.brandPrimaryColor],
    ['brand_secondary_color', input.brandSecondaryColor],
  ] as const) {
    if (value !== undefined) {
      const color = value?.trim() || null;
      if (color && !HEX_COLOR.test(color)) throw new Error('Brand colours must be hex values like #2e5b4c.');
      patch[column] = color;
    }
  }
  if (input.brandDescription !== undefined) patch.brand_description = clean(input.brandDescription);
  if (input.socialLinks !== undefined) {
    const links: Record<string, string> = {};
    for (const [platform, url] of Object.entries(input.socialLinks ?? {})) {
      const key = platform.trim();
      const value = url?.trim();
      if (key && value) links[key] = value;
    }
    patch.social_links = links;
  }
  if (Object.keys(patch).length === 0) return;

  await writeOrganization(who.studioId, who.personId, patch, 'branding_updated');
}

const LOGO_BUCKET = 'weave-files';
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

function logoDirectory(studioId: string): string {
  return `${studioId}/organisation/`;
}

function isLogoPath(studioId: string, path: string): boolean {
  const prefix = logoDirectory(studioId);
  if (!path.startsWith(prefix)) return false;
  return /^[\da-f-]{36}-[\w.-]*$/i.test(path.slice(prefix.length));
}

/** Signed URLs for the organisation logos, for authenticated studio pages. */
export async function organizationLogoUrls(): Promise<{ primary: string | null; secondary: string | null }> {
  const who = await whoIsAsking();
  if (!who) return { primary: null, secondary: null };

  const org = await organization();
  const paths = [org?.logoPath, org?.secondaryLogoPath].filter(
    (path): path is string => Boolean(path && isLogoPath(who.studioId, path)),
  );
  if (paths.length === 0) return { primary: null, secondary: null };

  const { data } = await db.storage.from(LOGO_BUCKET).createSignedUrls(paths, 60 * 60);
  const urls = new Map((data ?? []).filter((r) => r.path && r.signedUrl).map((r) => [r.path!, r.signedUrl!]));
  return {
    primary: org?.logoPath ? urls.get(org.logoPath) ?? null : null,
    secondary: org?.secondaryLogoPath ? urls.get(org.secondaryLogoPath) ?? null : null,
  };
}

export async function uploadOrganizationLogo(formData: FormData): Promise<{ ok: true }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const kind = String(formData.get('kind') ?? 'primary');
  if (kind !== 'primary' && kind !== 'secondary') throw new Error('Select which logo to replace.');
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) throw new Error('Choose a logo file.');
  if (!LOGO_TYPES.includes(file.type)) throw new Error('Logo must be a PNG, JPEG, WebP or SVG image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Logo must be 5 MB or smaller.');

  const ext = (file.name.split('.').pop() ?? 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${logoDirectory(who.studioId)}${kind}-${randomUUID()}.${ext}`;
  const { error } = await db.storage.from(LOGO_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    console.error('Could not upload organisation logo:', error);
    throw new Error('Could not upload that logo');
  }

  const column = kind === 'primary' ? 'logo_path' : 'secondary_logo_path';
  await writeOrganization(who.studioId, who.personId, { [column]: path }, 'logo_updated');
  return { ok: true };
}

export async function removeOrganizationLogo(kind: 'primary' | 'secondary'): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const org = await organization();
  const column = kind === 'primary' ? 'logo_path' : 'secondary_logo_path';
  const existing = kind === 'primary' ? org?.logoPath : org?.secondaryLogoPath;
  await writeOrganization(who.studioId, who.personId, { [column]: null }, 'logo_removed');
  if (existing && isLogoPath(who.studioId, existing)) {
    await db.storage.from(LOGO_BUCKET).remove([existing]);
  }
}

/* ---- Locations --------------------------------------------------------------- */

type LocationRow = {
  id: string; name: string; type: string | null;
  address: string | null; city: string | null; state: string | null; country: string | null;
  email: string | null; phone: string | null;
  is_primary: boolean; status: 'active' | 'inactive';
};

function locationOf(row: LocationRow): OrganizationLocation {
  return {
    id: row.id, name: row.name, type: row.type,
    address: row.address, city: row.city, state: row.state, country: row.country,
    email: row.email, phone: row.phone,
    isPrimary: row.is_primary, status: row.status,
  };
}

export async function locations(): Promise<OrganizationLocation[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('organization_locations')
    .select('id, name, type, address, city, state, country, email, phone, is_primary, status')
    .eq('studio_id', who.studioId)
    .order('is_primary', { ascending: false })
    .order('name', { ascending: true });
  if (error) {
    console.error('Failed to read locations:', error);
    return [];
  }
  return ((data ?? []) as unknown as LocationRow[]).map(locationOf);
}

type LocationInput = {
  name: string;
  type?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  isPrimary?: boolean;
};

async function clearPrimaryLocations(studioId: string): Promise<void> {
  await db.from('organization_locations')
    .update({ is_primary: false, updated_at: new Date().toISOString() })
    .eq('studio_id', studioId)
    .eq('is_primary', true);
}

export async function createLocation(input: LocationInput): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('Give the location a name.');

  if (input.isPrimary) await clearPrimaryLocations(who.studioId);

  const { data, error } = await db.from('organization_locations').insert({
    studio_id: who.studioId,
    name,
    type: clean(input.type),
    address: clean(input.address),
    city: clean(input.city),
    state: clean(input.state),
    country: clean(input.country),
    email: clean(input.email),
    phone: clean(input.phone),
    is_primary: Boolean(input.isPrimary),
  }).select('id').single();
  if (error || !data) {
    console.error('Could not create location:', error);
    throw new Error('Could not create that location');
  }

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'location', subject_id: data.id,
    action: 'created', actor_id: who.personId, payload: { name },
  });
  revalidatePath('/settings/locations');
  return { id: data.id };
}

export async function updateLocation(input: LocationInput & { id: string }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const name = input.name.trim();
  if (!name) throw new Error('Give the location a name.');

  if (input.isPrimary) await clearPrimaryLocations(who.studioId);

  const { error } = await db.from('organization_locations').update({
    name,
    type: clean(input.type),
    address: clean(input.address),
    city: clean(input.city),
    state: clean(input.state),
    country: clean(input.country),
    email: clean(input.email),
    phone: clean(input.phone),
    ...(input.isPrimary !== undefined ? { is_primary: Boolean(input.isPrimary) } : {}),
    updated_at: new Date().toISOString(),
  }).eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not save that location');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'location', subject_id: input.id,
    action: 'amended', actor_id: who.personId, payload: { name },
  });
  revalidatePath('/settings/locations');
}

export async function setLocationStatus(input: { id: string; status: 'active' | 'inactive' }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  const patch: Record<string, unknown> = { status: input.status, updated_at: new Date().toISOString() };
  if (input.status === 'inactive') patch.is_primary = false;

  const { error } = await db.from('organization_locations')
    .update(patch)
    .eq('id', input.id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  await db.from('events').insert({
    studio_id: who.studioId, subject_type: 'location', subject_id: input.id,
    action: input.status === 'inactive' ? 'deactivated' : 'activated',
    actor_id: who.personId, payload: {},
  });
  revalidatePath('/settings/locations');
}

export async function setPrimaryLocation(id: string): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  requireOrgManager(who.systemRole);

  await clearPrimaryLocations(who.studioId);
  const { error } = await db.from('organization_locations')
    .update({ is_primary: true, status: 'active', updated_at: new Date().toISOString() })
    .eq('id', id).eq('studio_id', who.studioId);
  if (error) throw new Error('Could not do that');

  revalidatePath('/settings/locations');
}

/* ---- Members and roles --------------------------------------------------------- */

export async function members(): Promise<OrgMember[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  const { data, error } = await db.from('people')
    .select('id, name, email, phone, system_role, suspended_at, left_at, joined_at, '
      + 'department:departments!people_department_id_fkey(name), position:positions!people_position_id_fkey(title)')
    .eq('studio_id', who.studioId)
    .not('joined_at', 'is', null)
    .not('auth_user_id', 'is', null)
    .order('joined_at', { ascending: true });

  if (error) {
    console.error('Failed to read members:', error);
    return [];
  }

  return ((data ?? []) as unknown as {
    id: string; name: string; email: string | null; phone: string | null;
    system_role: SystemRole; suspended_at: string | null; left_at: string | null;
    joined_at: string;
    department: { name: string } | null;
    position: { title: string } | null;
  }[]).map((row) => ({
    personId: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    systemRole: row.system_role,
    employmentStatus: employmentStatusOf({ leftAt: row.left_at, suspendedAt: row.suspended_at }),
    departmentName: row.department?.name ?? null,
    positionTitle: row.position?.title ?? null,
    joinedAt: row.joined_at,
  }));
}

/** System role changes ride on amendMember, whose owner-only guard already applies. */
export async function setMemberRole(personId: string, systemRole: SystemRole): Promise<void> {
  if (!SYSTEM_ROLES.some((r) => r.value === systemRole)) throw new Error('Select a system role.');
  await amendMember({ personId, systemRole });
  revalidatePath('/settings/members');
  revalidatePath('/settings/roles');
}
