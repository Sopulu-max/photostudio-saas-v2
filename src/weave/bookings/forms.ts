'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { BOOKING_FORM_ID, type BookingFormDesign, type BookingFormField, type PublicBookingForm, type StaffBookingForm, type StudioBookingForm } from './formShape';
import { validFormDesign, validFormResponse } from './formValidation';
import { bookingPackageChoices } from './packageQueries';
import { packageWriteLines } from './packageSelection';
import type { PackageQuantity } from './shape';

const STAFF_COLUMNS = 'id, title, introduction, ask_date, ask_details, ask_packages, ask_phone, ask_scheduled, ask_delivery, ask_occasions, ask_outfits, ask_pictures, block_order, fields, updated_at, is_standard, service_category_id';
const COLUMNS = `${STAFF_COLUMNS}, public_token, published_at`;
type StaffRow = {
  id: string; title: string; introduction: string;
  ask_date: boolean; ask_details: boolean; ask_packages: boolean;
  ask_phone: boolean; ask_scheduled: boolean; ask_delivery: boolean;
  ask_occasions: boolean; ask_outfits: boolean; ask_pictures: boolean;
  block_order: string[];
  fields: BookingFormField[];
  updated_at: string;
  is_standard: boolean;
  service_category_id: string | null;
};
type Row = StaffRow & { public_token: string; published_at: string | null };

function designOf(row: StaffRow): BookingFormDesign {
  return {
    title: row.title, introduction: row.introduction, askDate: row.ask_date, askDetails: row.ask_details,
    askPackages: row.ask_packages, fields: row.fields,
    askPhone: row.ask_phone, askScheduled: row.ask_scheduled, askDelivery: row.ask_delivery,
    askOccasions: row.ask_occasions, askOutfits: row.ask_outfits, askPictures: row.ask_pictures,
    blockOrder: row.block_order ?? [],
  };
}

function record(row: Row, domainIds: string[] = []): StudioBookingForm {
  return { ...staffRecord(row, domainIds), token: row.public_token, publishedAt: row.published_at };
}

function staffRecord(row: StaffRow, domainIds: string[] = []): StaffBookingForm {
  return {
    ...designOf(row), id: row.id, revisedAt: row.updated_at, isStandard: row.is_standard,
    domainIds, serviceCategoryId: row.service_category_id,
  };
}

/** Form id to its bound domain ids, for every form this studio owns. */
async function formDomainIds(studioId: string): Promise<Map<string, string[]>> {
  const { data } = await db.from('form_domains')
    .select('form_id, domain_id').eq('studio_id', studioId);
  const out = new Map<string, string[]>();
  for (const row of (data ?? []) as unknown as { form_id: string; domain_id: string }[]) {
    const list = out.get(row.form_id) ?? [];
    list.push(row.domain_id);
    out.set(row.form_id, list);
  }
  return out;
}

export async function defaultBookingFormId(): Promise<string | null> {
  const who = await whoIsAsking();
  if (!who) return null;
  const { data, error } = await db.from('studios').select('default_booking_form_id').eq('id', who.studioId).single();
  if (error) {
    console.error('Could not read default booking form:', error);
    throw new Error('Default booking form unavailable.');
  }
  return data.default_booking_form_id;
}

export async function setDefaultBookingForm(id: string | null): Promise<{ problem?: string }> {
  const who = await whoIsAsking();
  if (!who) return { problem: 'Sign in to change the default booking form.' };
  if (id !== null && !BOOKING_FORM_ID.test(id)) return { problem: 'Booking form unavailable.' };
  const { error } = await db.from('studios').update({ default_booking_form_id: id })
    .eq('id', who.studioId).select('id').single();
  if (error) {
    if (error.code === '23503') return { problem: 'Booking form unavailable.' };
    console.error('Could not set default booking form:', error);
    return { problem: 'Could not save the default booking form.' };
  }
  revalidatePath('/bookings/forms');
  revalidatePath('/bookings/new');
  return {};
}

export async function staffBookingForms(): Promise<StaffBookingForm[]> {
  const who = await whoIsAsking();
  if (!who) return [];
  const [{ data, error }, bindings] = await Promise.all([
    db.from('booking_forms').select(STAFF_COLUMNS)
      .eq('studio_id', who.studioId).order('is_standard', { ascending: false }).order('title').order('id'),
    formDomainIds(who.studioId),
  ]);
  if (error) {
    console.error('Could not read staff booking forms:', error);
    throw new Error('Booking forms unavailable.');
  }
  return ((data ?? []) as unknown as StaffRow[]).map((row) => staffRecord(row, bindings.get(row.id) ?? []));
}

export async function studioBookingForms(): Promise<(StudioBookingForm & { submissions: number })[] | null> {
  const who = await whoIsAsking();
  if (!who) return null;
  const { data, error } = await db.from('booking_forms')
    .select(`${COLUMNS}, requests:bookings!bookings_request_form_studio_fkey(count)`)
    .eq('studio_id', who.studioId).not('requests.requested_at', 'is', null)
    .order('is_standard', { ascending: false }).order('created_at', { ascending: false });
  if (error) {
    console.error('Could not read booking forms:', error);
    return null;
  }
  const bindings = await formDomainIds(who.studioId);
  return ((data ?? []) as unknown as (Row & { requests: { count: number }[] })[])
    .map((row) => ({ ...record(row, bindings.get(row.id) ?? []), submissions: row.requests[0]?.count ?? 0 }));
}

export async function studioBookingForm(id: string): Promise<StudioBookingForm | null> {
  const who = await whoIsAsking();
  if (!who || !BOOKING_FORM_ID.test(id)) return null;
  const { data, error } = await db.from('booking_forms').select(COLUMNS)
    .eq('studio_id', who.studioId).eq('id', id).maybeSingle();
  if (error) {
    console.error('Could not read booking form:', error);
    throw new Error('Booking form unavailable.');
  }
  if (!data) return null;
  const bindings = await formDomainIds(who.studioId);
  const row = data as unknown as Row;
  return record(row, bindings.get(row.id) ?? []);
}

export async function createBookingForm(title: string): Promise<{ id: string }> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');
  const design = validFormDesign({ title, introduction: '', askDate: true, askDetails: true, askPackages: false, fields: [] });
  const { data, error } = await db.from('booking_forms').insert({ studio_id: who.studioId, title: design.title })
    .select('id').single();
  if (error || !data) {
    console.error('Could not create booking form:', error);
    throw new Error('Could not create the booking form.');
  }
  revalidatePath('/bookings/forms');
  revalidatePath('/bookings/new');
  return { id: data.id };
}

export async function saveBookingForm(input: {
  id: string; revisedAt: string; design: BookingFormDesign; publication?: 'publish' | 'unpublish';
  domainIds?: string[]; serviceCategoryId?: string | null;
}): Promise<StudioBookingForm> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');
  if (!BOOKING_FORM_ID.test(input.id)) throw new Error('Booking form unavailable.');
  const design = validFormDesign(input.design);

  /* The binding is validated against this studio's domains before anything
   * is written, and a bound category pulls its domain into the binding. */
  let binding: { domainIds: string[]; serviceCategoryId: string | null } | null = null;
  if (input.domainIds !== undefined || input.serviceCategoryId !== undefined) {
    const requested = [...new Set(input.domainIds ?? [])];
    const { data: owned } = await db.from('service_domains')
      .select('id').eq('studio_id', who.studioId).in('id', requested.length ? requested : ['00000000-0000-0000-0000-000000000000']);
    if ((owned ?? []).length !== requested.length) throw new Error('Select domains in this organisation.');
    const serviceCategoryId = input.serviceCategoryId?.trim() || null;
    if (serviceCategoryId) {
      const { data: category } = await db.from('service_categories')
        .select('id, domain_id').eq('id', serviceCategoryId).eq('studio_id', who.studioId).maybeSingle();
      if (!category) throw new Error('Select a service category in this organisation.');
      if (!requested.includes(category.domain_id)) requested.push(category.domain_id);
    }
    binding = { domainIds: requested, serviceCategoryId };
  }

  const { data, error } = await db.from('booking_forms').update({
    title: design.title, introduction: design.introduction, ask_date: design.askDate,
    ask_details: design.askDetails, ask_packages: design.askPackages, fields: design.fields,
    ask_phone: design.askPhone === true, ask_scheduled: design.askScheduled === true,
    ask_delivery: design.askDelivery === true, ask_occasions: design.askOccasions === true,
    ask_outfits: design.askOutfits === true, ask_pictures: design.askPictures === true,
    block_order: design.blockOrder ?? [],
    ...(binding ? { service_category_id: binding.serviceCategoryId } : {}),
    ...(input.publication === 'publish' && { published_at: new Date().toISOString() }),
    ...(input.publication === 'unpublish' && { published_at: null }),
  }).eq('studio_id', who.studioId).eq('id', input.id).eq('updated_at', input.revisedAt).select(COLUMNS).maybeSingle();
  if (error) {
    console.error('Could not save booking form:', error);
    throw new Error('Could not save the booking form.');
  }
  if (!data) throw new Error('This form changed in another session. Reload it before saving.');

  if (binding) {
    await db.from('form_domains').delete().eq('form_id', input.id).eq('studio_id', who.studioId);
    if (binding.domainIds.length > 0) {
      const { error: linkError } = await db.from('form_domains').insert(binding.domainIds.map((domainId) => ({
        studio_id: who.studioId, form_id: input.id, domain_id: domainId,
      })));
      if (linkError) throw new Error('Could not save the booking form.');
    }
  }

  const saved = record(data as unknown as Row, binding?.domainIds ?? (await formDomainIds(who.studioId)).get(input.id) ?? []);
  revalidatePath('/bookings/forms');
  revalidatePath('/bookings/new');
  revalidatePath(`/bookings/forms/${input.id}`);
  revalidatePath(`/f/${saved.token}`);
  return saved;
}

async function publishedForm(token: string): Promise<{ form: PublicBookingForm; studioId: string } | null> {
  if (!BOOKING_FORM_ID.test(token)) return null;
  const { data, error } = await db.from('booking_forms').select(`${COLUMNS}, studio_id, studio:studios!booking_forms_studio_id_fkey(name)`)
    .eq('public_token', token).not('published_at', 'is', null).maybeSingle();
  if (error) {
    console.error('Could not open published booking form:', error);
    throw new Error('Booking form unavailable.');
  }
  if (!data) return null;
  const row = data as unknown as Row & { studio_id: string; studio: { name: string } | null };
  const { data: bindings } = await db.from('form_domains')
    .select('domain_id, domain:service_domains!form_domains_domain_id_fkey(name)')
    .eq('studio_id', row.studio_id).eq('form_id', row.id);
  const domains = ((bindings ?? []) as unknown as { domain_id: string; domain: { name: string } | null }[])
    .flatMap((b) => b.domain ? [{ id: b.domain_id, name: b.domain.name }] : []);
  return {
    studioId: row.studio_id,
    form: {
      ...designOf(row), token: row.public_token, revisedAt: row.updated_at,
      studioName: row.studio?.name ?? 'Studio',
      domains, serviceCategoryId: row.service_category_id,
    },
  };
}

export async function publicBookingForm(token: string) {
  return (await publishedForm(token))?.form ?? null;
}

export async function publicBookingFormPage(token: string) {
  const published = await publishedForm(token);
  if (!published) return null;
  const { form, studioId } = published;
  return { form, catalogue: form.askPackages ? await bookingPackageChoices(studioId, true) : [] };
}

export async function submitBookingForm(input: {
  token: string; revisedAt: string; name: string; email: string | null; details: string; preferredDate: string;
  answers: Record<string, string>; packages?: PackageQuantity[];
  /** The domains the client says this booking is for — one of the form's bound domains, or both. */
  domainIds?: string[];
}): Promise<{ token: string }> {
  const published = await publishedForm(input.token);
  const current = published?.form ?? null;
  const changed = 'This booking form changed or closed. Reload the page to continue.';
  if (!current || !published || current.revisedAt !== input.revisedAt) throw new Error(changed);

  /* The choice is offered only from what the form is bound to — a client
   * cannot classify a booking into a domain this form does not serve. */
  const offered = new Set(current.domains.map((d) => d.id));
  const chosen = [...new Set(input.domainIds ?? [])];
  if (chosen.some((id) => !offered.has(id))) throw new Error(changed);
  const response = validFormResponse(current, input);
  const packages = packageWriteLines(input.packages ?? []);
  if (packages.length && !current.askPackages) throw new Error(changed);
  const args = {
    p_token: current.token, p_revision: current.revisedAt, p_name: response.name,
    p_email: response.email, p_details: response.details, p_date: response.preferredDate, p_answers: response.answers,
  };
  const { data, error } = packages.length
    ? await db.rpc('submit_booking_form_with_packages', { ...args, p_packages: packages })
    : await db.rpc('submit_studio_booking_form', args);
  if (error || typeof data !== 'string') {
    if (error?.message === 'Booking form unavailable or changed') throw new Error(changed);
    if (error?.code === 'P0001') throw new Error(error.message);
    console.error('Could not submit booking form:', error);
    throw new Error('Could not send the booking request.');
  }

  /* The stated choice replaces the binding the RPC stamped at birth. A
   * bound category keeps its domain standing in the booking regardless. */
  if (input.domainIds !== undefined) {
    const { data: created } = await db.from('bookings').select('id')
      .eq('studio_id', published.studioId).eq('request_token', data).maybeSingle();
    if (created) {
      const final = new Set(chosen);
      if (current.serviceCategoryId) {
        const { data: category } = await db.from('service_categories').select('domain_id')
          .eq('id', current.serviceCategoryId).eq('studio_id', published.studioId).maybeSingle();
        if (category) final.add(category.domain_id);
      }
      await db.from('booking_domains').delete()
        .eq('booking_id', created.id).eq('studio_id', published.studioId);
      if (final.size > 0) {
        await db.from('booking_domains').insert([...final].map((domainId) => ({
          studio_id: published.studioId, booking_id: created.id, domain_id: domainId,
        })));
      }
    }
  }

  revalidatePath('/');
  revalidatePath('/bookings');
  revalidatePath('/bookings/requests');
  revalidatePath('/bookings/forms');
  revalidatePath('/dashboard');
  return { token: data };
}
