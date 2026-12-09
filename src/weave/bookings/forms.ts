'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { BOOKING_FORM_ID, type BookingFormDesign, type BookingFormField, type PublicBookingForm, type StaffBookingForm, type StudioBookingForm } from './formShape';
import { validFormDesign, validFormResponse } from './formValidation';
import { bookingPackageChoices } from './packageQueries';
import { packageWriteLines } from './packageSelection';
import type { PackageQuantity } from './shape';

const STAFF_COLUMNS = 'id, title, introduction, ask_date, ask_details, ask_packages, fields, updated_at, is_standard';
const COLUMNS = `${STAFF_COLUMNS}, public_token, published_at`;
type StaffRow = {
  id: string; title: string; introduction: string;
  ask_date: boolean; ask_details: boolean; ask_packages: boolean; fields: BookingFormField[];
  updated_at: string;
  is_standard: boolean;
};
type Row = StaffRow & { public_token: string; published_at: string | null };

function designOf(row: StaffRow): BookingFormDesign {
  return {
    title: row.title, introduction: row.introduction, askDate: row.ask_date, askDetails: row.ask_details,
    askPackages: row.ask_packages, fields: row.fields,
  };
}

function record(row: Row): StudioBookingForm {
  return { ...staffRecord(row), token: row.public_token, publishedAt: row.published_at };
}

function staffRecord(row: StaffRow): StaffBookingForm {
  return { ...designOf(row), id: row.id, revisedAt: row.updated_at, isStandard: row.is_standard };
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
  const { data, error } = await db.from('booking_forms').select(STAFF_COLUMNS)
    .eq('studio_id', who.studioId).order('is_standard', { ascending: false }).order('title').order('id');
  if (error) {
    console.error('Could not read staff booking forms:', error);
    throw new Error('Booking forms unavailable.');
  }
  return ((data ?? []) as unknown as StaffRow[]).map(staffRecord);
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
  return ((data ?? []) as unknown as (Row & { requests: { count: number }[] })[])
    .map((row) => ({ ...record(row), submissions: row.requests[0]?.count ?? 0 }));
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
  return data ? record(data as unknown as Row) : null;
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
}): Promise<StudioBookingForm> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first.');
  if (!BOOKING_FORM_ID.test(input.id)) throw new Error('Booking form unavailable.');
  const design = validFormDesign(input.design);
  const { data, error } = await db.from('booking_forms').update({
    title: design.title, introduction: design.introduction, ask_date: design.askDate,
    ask_details: design.askDetails, ask_packages: design.askPackages, fields: design.fields,
    ...(input.publication === 'publish' && { published_at: new Date().toISOString() }),
    ...(input.publication === 'unpublish' && { published_at: null }),
  }).eq('studio_id', who.studioId).eq('id', input.id).eq('updated_at', input.revisedAt).select(COLUMNS).maybeSingle();
  if (error) {
    console.error('Could not save booking form:', error);
    throw new Error('Could not save the booking form.');
  }
  if (!data) throw new Error('This form changed in another session. Reload it before saving.');
  const saved = record(data as unknown as Row);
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
  return {
    studioId: row.studio_id,
    form: { ...designOf(row), token: row.public_token, revisedAt: row.updated_at, studioName: row.studio?.name ?? 'Studio' },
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
}): Promise<{ token: string }> {
  const current = await publicBookingForm(input.token);
  const changed = 'This booking form changed or closed. Reload the page to continue.';
  if (!current || current.revisedAt !== input.revisedAt) throw new Error(changed);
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
  revalidatePath('/');
  revalidatePath('/bookings');
  revalidatePath('/bookings/requests');
  revalidatePath('/bookings/forms');
  revalidatePath('/dashboard');
  return { token: data };
}
