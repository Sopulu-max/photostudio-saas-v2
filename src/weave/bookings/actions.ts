'use server';

import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { avatarUrls } from '@/weave/people/avatarStorage';
import { galleryForAcceptedJob } from '@/weave/packages/accepting';
import { invoiceFrom, paymentFrom } from '@/weave/payments/forms';
import { INVOICE_TOKEN } from '@/weave/payments/shape';
import { BOOKING_FORM_ID, type BookingFormField, type BookingFormSubmission } from './formShape';
import { captureBookingFormResponse } from './formValidation';
import { BOOKING_STAGES, MAX_BOOKING_OCCASIONS, type BookingListEntry, type BookingOccasion, type BookingStage, type PackageAnswer, type PackageQuantity, type Turn } from './shape';
import { packageWriteLines } from './packageSelection';

/**
 * A stated count for a booking: a whole number, or null when not recorded.
 * Blank is null; anything that is not a whole non-negative number is refused.
 */
function validCount(value: number | null | undefined, label: string): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0) throw new Error(`Enter a valid ${label}.`);
  return value;
}

/** A YYYY-MM-DD day that exists on a calendar (2026-02-30 does not). */
function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
}

/**
 * The occasions as they will be written: entered order kept, blank rows
 * dropped, words trimmed as they always were on a booking. A row with a
 * word only, or a day only, is kept — both are real states.
 */
function normaliseOccasions(input: readonly BookingOccasion[] | undefined): BookingOccasion[] {
  const rows = (input ?? []).flatMap(({ occasion, occasionOn }) => {
    const word = occasion?.trim() || null;
    const day = occasionOn?.trim() || null;
    return word || day ? [{ occasion: word, occasionOn: day }] : [];
  });
  if (rows.length > MAX_BOOKING_OCCASIONS) {
    throw new Error(`A booking can have up to ${MAX_BOOKING_OCCASIONS} occasions.`);
  }
  for (const { occasionOn } of rows) {
    if (occasionOn && !validDay(occasionOn)) throw new Error('Enter a valid occasion date.');
  }
  return rows;
}

/**
 * Occasions by booking, in entered order, for readings that name occasions
 * without drawing the booking. Scoped to the studio; booking ids outside it
 * simply never appear.
 */
export async function occasionRowsFor(
  studioId: string, bookingIds?: string[],
): Promise<Map<string, BookingOccasion[]>> {
  const byBooking = new Map<string, BookingOccasion[]>();
  if (bookingIds && bookingIds.length === 0) return byBooking;
  let query = db.from('booking_occasions')
    .select('booking_id, occasion, occasion_on')
    .eq('studio_id', studioId)
    .order('position', { ascending: true });
  if (bookingIds) query = query.in('booking_id', bookingIds);
  const { data, error } = await query;
  if (error) {
    console.error('Could not read booking occasions:', error.code);
    return byBooking;
  }
  for (const row of (data ?? []) as unknown as { booking_id: string; occasion: string | null; occasion_on: string | null }[]) {
    const list = byBooking.get(row.booking_id) ?? [];
    list.push({ occasion: row.occasion, occasionOn: row.occasion_on });
    byBooking.set(row.booking_id, list);
  }
  return byBooking;
}

/**
 * Bookings, read as a board.
 *
 * Grouped by WHOSE TURN IT IS rather than by stage of production. In a studio
 * most waiting is not the studio's own — the client has not chosen selects, has
 * not approved, has not paid — and a board that shows those beside your own
 * work misreports the day's load every time it is looked at.
 */
export async function bookingsHeld({ includeAvatars = false } = {}): Promise<BookingListEntry[]> {
  const who = await whoIsAsking();
  if (!who) return [];

  /*
   * One query for the whole board. A board is read constantly, and four round
   * trips to draw one screen is how an app starts feeling like a website.
   *
   * Finished work is capped below: a done column that grows forever stops being
   * a reading and becomes an archive, and nobody scrolls an archive.
   */
  /*
   * Only work the studio has actually taken on. An unanswered request is not
   * yet work — it is a question — and a refused one never will be. Letting
   * either sit in these four columns would misreport the day's load, which is
   * the one thing this board exists not to do.
   */
  const [{ data, error }, links, domainRows, categoryRows, occasionRows] = await Promise.all([
    db.from('bookings')
      .select('id, wants, turn, stage, scheduled_for, at, created_at, service_category_id, delivery_date, outfits, pictures_total, client:people(name, avatar_path)')
      .eq('studio_id', who.studioId)
      .eq('client.studio_id', who.studioId)
      .not('accepted_at', 'is', null)
      .order('created_at', { ascending: false }),
    db.from('booking_domains').select('booking_id, domain_id').eq('studio_id', who.studioId),
    db.from('service_domains').select('id, name').eq('studio_id', who.studioId),
    db.from('service_categories').select('id, name').eq('studio_id', who.studioId),
    db.from('booking_occasions').select('booking_id, occasion, occasion_on')
      .eq('studio_id', who.studioId).order('position', { ascending: true }),
  ]);

  if (error || occasionRows.error) {
    console.error('Failed to read the board:', error ?? occasionRows.error);
    throw new Error('Could not read the board');
  }

  const rows = (data ?? []) as unknown as {
    id: string; wants: string | null; turn: Turn; stage: BookingStage;
    scheduled_for: string | null; at: string | null; created_at: string;
    service_category_id: string | null; delivery_date: string | null;
    outfits: number | null; pictures_total: number | null;
    client: { name: string; avatar_path: string | null } | null;
  }[];

  const domainNames = new Map(
    ((domainRows.data ?? []) as unknown as { id: string; name: string }[]).map((d) => [d.id, d.name]),
  );
  const categoryNames = new Map(
    ((categoryRows.data ?? []) as unknown as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );
  const domainsByBooking = new Map<string, string[]>();
  for (const link of (links.data ?? []) as unknown as { booking_id: string; domain_id: string }[]) {
    const list = domainsByBooking.get(link.booking_id) ?? [];
    list.push(link.domain_id);
    domainsByBooking.set(link.booking_id, list);
  }
  const occasionsByBooking = new Map<string, BookingOccasion[]>();
  for (const row of (occasionRows.data ?? []) as unknown as { booking_id: string; occasion: string | null; occasion_on: string | null }[]) {
    const list = occasionsByBooking.get(row.booking_id) ?? [];
    list.push({ occasion: row.occasion, occasionOn: row.occasion_on });
    occasionsByBooking.set(row.booking_id, list);
  }

  const faces = includeAvatars ? await avatarUrls(who.studioId, rows.map((row) => row.client?.avatar_path ?? null)) : null;
  const cards = rows.map((r) => {
    const domainIds = domainsByBooking.get(r.id) ?? [];
    return {
      id: r.id,
      wants: r.wants,
      clientName: r.client?.name ?? null,
      avatarUrl: faces?.get(r.client?.avatar_path ?? '') ?? null,
      turn: r.turn,
      stage: r.stage,
      occasions: occasionsByBooking.get(r.id) ?? [],
      on: r.scheduled_for,
      at: r.at,
      createdAt: r.created_at,
      domainIds,
      domainNames: domainIds.flatMap((id) => {
        const name = domainNames.get(id);
        return name ? [name] : [];
      }),
      serviceCategoryId: r.service_category_id,
      serviceCategoryName: r.service_category_id ? categoryNames.get(r.service_category_id) ?? null : null,
      deliveryDate: r.delivery_date,
      outfits: r.outfits,
      picturesTotal: r.pictures_total,
    };
  });

  /*
   * Soonest first, undated last. A booking with no day is a real state and the
   * one somebody has to act on, so it is not hidden — it just does not pretend
   * to a place in a sequence of dates.
   */
  return cards.sort((a, b) => (a.on ?? '9999').localeCompare(b.on ?? '9999'));
}

/**
 * Start a booking from what you actually know.
 *
 * The studio selects a client record or creates one as part of the booking.
 *
 * A name identifies the client record. Email is useful contact information,
 * but it is not required to record work; a phone number remains required.
 *
 * It does NOT make an account a condition of being booked. A client still
 * never signs up to have work done; these are the details the studio holds,
 * not credentials the client supplies.
 */
export async function createBooking(input: {
  bookingId: string;
  clientId?: string | null;
  /** Optional invoice and initial payment fields from the studio's form. */
  billing?: FormData;
  form?: { id: string; revisedAt: string; answers: Record<string, string>; details?: string; preferredDate?: string };
  clientName: string;
  /** Optional contact email and required phone number. */
  clientEmail?: string | null;
  clientPhone?: string | null;
  wants?: string;
  /**
   * What the booking is for, in the studio's own words, and the day each
   * occasion itself falls on — one entry per occasion, in entered order.
   *
   * Free text, never a fixed list. The system before last hardcoded birthday
   * and wedding and this project spent a year dissolving that; nothing in
   * the engine behaves differently for one word than another, so nothing
   * earns a kind. Several entries are several things the booking is for.
   *
   * An entry's `occasionOn` is NOT the day the studio works — that is `on`.
   * They come apart whenever a studio shoots a pre-wedding session, or
   * photographs a christening the day after.
   */
  occasions?: BookingOccasion[];
  /**
   * Who from the studio is on it, and what they do if it is not on their
   * record yet. The role is written to the PERSON — it is what they are at
   * the studio, not what they are on this booking.
   */
  crew?: { personId: string }[];
  /**
   * The service domains this booking is for, as configured in Settings —
   * one, both, or none. Undefined means "the chosen form's binding stands";
   * an explicit list (even empty) is the studio's stated choice at intake
   * and wins. The RPC stamps the resolved classification onto the booking
   * in the same transaction.
   */
  domainIds?: string[];
  serviceCategoryId?: string | null;
  /**
   * When the work happens, and at what hour if that is settled.
   *
   * Columns on the booking: the studio does one piece of work on one day.
   * What that work is FOR is the occasion rows above — a word and its own
   * day each, with no time and no crew of their own.
   *
   * Both optional. "Agreed, day to be settled" is a real state and the
   * commonest one at the moment a booking is taken, and a day with no hour
   * agreed yet is another.
   */
  on?: string | null;
  at?: string | null;
  packages?: PackageQuantity[];
  /** The day the studio promises to deliver this job. Optional at intake. */
  deliveryDate?: string | null;
  /** Outfits agreed for this booking. Optional at intake; null until recorded. */
  outfits?: number | null;
  /** Total pictures agreed for this booking. Optional at intake; null until recorded. */
  picturesTotal?: number | null;
}): Promise<{ id: string } | { problem: string }> {
  const who = await whoIsAsking();
  if (!who) return { problem: 'Sign in to start a booking.' };

  const name = input.clientName.trim();
  if (!name) return { problem: 'A client name is required.' };

  /*
   * Checked here and not only in the form. A server action is a public
   * endpoint — the form is a convenience in front of it, never the gate.
   */
  const email = input.clientEmail?.trim().toLowerCase() || null;
  const phone = input.clientPhone?.trim() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { problem: 'Enter a valid client email address.' };
  if (!phone) return { problem: 'A client phone number is required.' };

  /*
   * Also a check constraint on the table, because a server action is a public
   * endpoint and a form is only the convenience in front of it. Said here
   * first so the studio reads a sentence rather than a constraint violation.
   */
  const on = input.on?.trim() || null;
  const at = input.at?.trim() || null;
  if (at && !on) return { problem: 'A time needs a date.' };

  const deliveryDate = input.deliveryDate?.trim() || null;
  if (deliveryDate && !validDay(deliveryDate)) return { problem: 'Enter a valid delivery date.' };

  let outfits: number | null;
  let picturesTotal: number | null;
  try {
    outfits = validCount(input.outfits, 'number of outfits');
    picturesTotal = validCount(input.picturesTotal, 'total number of pictures');
  } catch (failure) {
    return { problem: failure instanceof Error ? failure.message : 'Invalid counts.' };
  }

  let occasions: BookingOccasion[];
  try {
    occasions = normaliseOccasions(input.occasions);
  } catch (failure) {
    return { problem: failure instanceof Error ? failure.message : 'Invalid occasions.' };
  }

  const id = input.bookingId;
  if (!INVOICE_TOKEN.test(id)) return { problem: 'Reload the form to start a booking.' };
  const clientId = input.clientId || null;
  if (clientId && !INVOICE_TOKEN.test(clientId)) return { problem: 'The selected client is unavailable.' };
  let packages;
  try {
    packages = packageWriteLines(input.packages ?? []);
  } catch (failure) {
    return { problem: failure instanceof Error ? failure.message : 'Invalid package selection.' };
  }
  const crew = [];
  const seen = new Set<string>();
  for (const mate of input.crew ?? []) {
    if (!INVOICE_TOKEN.test(mate.personId) || seen.has(mate.personId)) continue;
    seen.add(mate.personId);
    crew.push({ person_id: mate.personId });
  }

  let invoice = null;
  if (input.billing) {
    if (!(input.billing instanceof FormData)) return { problem: 'Invalid invoice details.' };
    try {
      const draft = invoiceFrom(input.billing);
      const receipt = input.billing.get('recordPayment') === 'on' ? paymentFrom(input.billing) : null;
      if (receipt && receipt.amount_minor > draft.total_minor) return { problem: 'Payment exceeds the invoice total.' };
      invoice = { ...draft, receipt };
    } catch (error) {
      return { problem: error instanceof Error ? error.message : 'Invalid invoice or payment details.' };
    }
  }

  /*
   * Resolve the classification before anything is written. An explicit
   * choice at intake stands — including an empty one, which says "none of
   * these". Without one, the chosen form's binding stands. Either way the
   * ids are checked against this studio's own configuration, and a chosen
   * category pulls its domain in.
   */
  let domainIds = input.domainIds;
  let serviceCategoryId = input.serviceCategoryId;
  if ((domainIds === undefined || serviceCategoryId === undefined) && input.form) {
    const [{ data: boundForm }, { data: boundLinks }] = await Promise.all([
      db.from('booking_forms').select('service_category_id')
        .eq('id', input.form.id).eq('studio_id', who.studioId).maybeSingle(),
      db.from('form_domains').select('domain_id')
        .eq('form_id', input.form.id).eq('studio_id', who.studioId),
    ]);
    if (domainIds === undefined) {
      domainIds = ((boundLinks ?? []) as unknown as { domain_id: string }[]).map((l) => l.domain_id);
    }
    if (serviceCategoryId === undefined) {
      serviceCategoryId = (boundForm as { service_category_id: string | null } | null)?.service_category_id ?? null;
    }
  }
  domainIds = [...new Set(domainIds ?? [])];
  serviceCategoryId = serviceCategoryId?.trim() || null;
  if (domainIds.length > 0 || serviceCategoryId) {
    const { data: owned } = await db.from('service_domains').select('id')
      .eq('studio_id', who.studioId).in('id', domainIds.length ? domainIds : ['00000000-0000-0000-0000-000000000000']);
    if ((owned ?? []).length !== domainIds.length) return { problem: 'Select domains in this organisation.' };
  }
  if (serviceCategoryId) {
    const { data: category } = await db.from('service_categories').select('id, domain_id')
      .eq('id', serviceCategoryId).eq('studio_id', who.studioId).maybeSingle();
    if (!category) return { problem: 'Select a service category in this organisation.' };
    if (!domainIds.includes(category.domain_id)) domainIds.push(category.domain_id);
  }

  const args = {
    p_studio_id: who.studioId, p_actor_id: who.personId, p_booking_id: id,
    p_booking: {
      ...(clientId ? { client_id: clientId } : {}),
      client_name: name, client_email: email, client_phone: phone,
      wants: input.wants?.trim() || null, packages,
      occasions: occasions.map(({ occasion, occasionOn }) => ({ occasion, occasion_on: occasionOn })),
      scheduled_for: on, at, crew, delivery_date: deliveryDate,
      outfits, pictures_total: picturesTotal,
      domain_ids: domainIds, service_category_id: serviceCategoryId,
    },
    p_invoice: invoice,
  };
  let formArgs;
  if (input.form) {
    if (!BOOKING_FORM_ID.test(input.form.id)) return { problem: 'Booking form unavailable.' };
    const { data: form, error } = await db.from('booking_forms').select('fields, ask_date, ask_details, ask_phone, ask_occasions, ask_outfits, ask_pictures, updated_at')
      .eq('studio_id', who.studioId).eq('id', input.form.id).maybeSingle();
    if (error) {
      console.error('Could not read the selected booking form:', error.code);
      return { problem: 'Could not read the selected booking form. Try again.' };
    }
    if (!form || form.updated_at !== input.form.revisedAt) {
      return { problem: 'The booking form changed or is unavailable. Reload the form and try again.' };
    }
    try {
      const response = captureBookingFormResponse({
        askDate: form.ask_date, askDetails: form.ask_details, fields: form.fields as BookingFormField[],
        askPhone: form.ask_phone, askOccasions: form.ask_occasions,
        askOutfits: form.ask_outfits, askPictures: form.ask_pictures,
      }, { ...input.form, details: input.form.details ?? input.wants, answers: input.form.answers ?? {} });
      formArgs = {
        p_booking: {
          ...args.p_booking, wants: response.details,
          ...(response.preferredDate && { asked_for: response.preferredDate }),
        },
        p_form_id: input.form.id,
        p_form_revision: input.form.revisedAt,
        p_answers: response.answers,
      };
    } catch (error) {
      return { problem: error instanceof Error ? error.message : 'Invalid booking form answers.' };
    }
  }

  const { data: created, error } = formArgs
    ? await db.rpc('start_studio_booking_with_form', { ...args, ...formArgs })
    : await db.rpc('start_studio_booking', args);
  if (error) {
    if (error.code === 'P0001') return { problem: error.message };
    console.error('Could not start booking:', error.code);
    return { problem: 'Could not save the booking. Check the details and try again.' };
  }

  revalidatePath('/');
  revalidatePath('/bookings');
  if (invoice) {
    revalidatePath('/payments');
    revalidatePath('/clients/[id]', 'page');
  }
  if (created && packages.length > 0) {
    try {
      const clientName = clientId ? (await db.from('people').select('name')
        .eq('studio_id', who.studioId).eq('id', clientId).maybeSingle().throwOnError()).data?.name ?? null : name;
      await galleryForAcceptedJob({
        studioId: who.studioId, bookingId: id, clientName, actorId: who.personId,
      });
    } catch (error) {
      console.error('Booking saved, but initial gallery could not be created:', error);
    }
  }

  revalidatePath('/galleries');
  revalidatePath('/dashboard');
  return { id };
}

/**
 * One booking, with everything that has happened to it.
 *
 * The history is read from the log rather than reconstructed from the row,
 * because the row only knows where the booking ended up. What a studio needs when
 * something has gone wrong is the sequence, and a row cannot tell you that.
 */
export type BookingDetail = {
  id: string;
  /** Who it is for, and the door to them. Null is reachable: a client can be
   *  deleted and the booking stands, because the history is worth more. */
  clientId: string | null;
  clientName: string | null;
  requesterName: string | null;
  wants: string | null;
  packageAnswers: PackageAnswer[];
  formSubmission: BookingFormSubmission | null;
  askedFor: string | null;
  turn: Turn;
  stage: BookingStage;
  /** What the booking is for, in entered order. Empty when none recorded. */
  occasions: BookingOccasion[];
  on: string | null;
  at: string | null;
  domainIds: string[];
  domainNames: string[];
  serviceCategoryId: string | null;
  serviceCategoryName: string | null;
  deliveryDate: string | null;
  /** Outfits agreed for this booking, as stated. Null until recorded. */
  outfits: number | null;
  /** Total pictures agreed for this booking, as stated. Null until recorded. */
  picturesTotal: number | null;
  startedAt: string;
  history: { id: string; action: string; at: string; payload: Record<string, unknown> }[];
};

export async function readBooking(id: string): Promise<BookingDetail | null> {
  const who = await whoIsAsking();
  if (!who) return null;

  const [booking, log, links, domainRows, categoryRows, occasionRows] = await Promise.all([
    db.from('bookings')
      .select('id, wants, package_answers, form_submission, turn, stage, asked_for, scheduled_for, '
        + 'at, created_at, client_id, requester_name, service_category_id, delivery_date, outfits, pictures_total, client:people(name)')
      .eq('id', id)
      .eq('studio_id', who.studioId)
      .eq('client.studio_id', who.studioId)
      .maybeSingle(),
    db.from('events')
      .select('id, action, at, payload')
      .eq('studio_id', who.studioId)
      .eq('subject_type', 'booking')
      .eq('subject_id', id)
      .order('at', { ascending: false }),
    db.from('booking_domains').select('domain_id')
      .eq('studio_id', who.studioId).eq('booking_id', id),
    db.from('service_domains').select('id, name').eq('studio_id', who.studioId),
    db.from('service_categories').select('id, name').eq('studio_id', who.studioId),
    db.from('booking_occasions').select('occasion, occasion_on')
      .eq('studio_id', who.studioId).eq('booking_id', id)
      .order('position', { ascending: true }),
  ]);

  if (occasionRows.error) {
    console.error('Failed to read the booking occasions:', occasionRows.error);
    throw new Error('Could not read that booking');
  }
  if (booking.error) {
    console.error('Failed to read the booking:', booking.error);
    throw new Error('Could not read that booking');
  }
  if (!booking.data) return null;

  const row = booking.data as unknown as {
    id: string; wants: string | null; package_answers: PackageAnswer[]; form_submission: BookingFormSubmission | null; turn: Turn; stage: BookingStage;
    asked_for: string | null; scheduled_for: string | null; at: string | null;
    created_at: string; client_id: string | null; requester_name: string | null;
    service_category_id: string | null; delivery_date: string | null;
    outfits: number | null; pictures_total: number | null; client: { name: string } | null;
  };

  const domainNameById = new Map(
    ((domainRows.data ?? []) as unknown as { id: string; name: string }[]).map((d) => [d.id, d.name]),
  );
  const categoryNameById = new Map(
    ((categoryRows.data ?? []) as unknown as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );
  const domainIds = ((links.data ?? []) as unknown as { domain_id: string }[]).map((l) => l.domain_id);

  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client?.name ?? null,
    requesterName: row.requester_name,
    wants: row.wants,
    packageAnswers: row.package_answers,
    formSubmission: row.form_submission,
    askedFor: row.asked_for,
    turn: row.turn,
    stage: row.stage,
    occasions: ((occasionRows.data ?? []) as unknown as { occasion: string | null; occasion_on: string | null }[])
      .map((o) => ({ occasion: o.occasion, occasionOn: o.occasion_on })),
    on: row.scheduled_for,
    at: row.at,
    domainIds,
    domainNames: domainIds.flatMap((id) => {
      const name = domainNameById.get(id);
      return name ? [name] : [];
    }),
    serviceCategoryId: row.service_category_id,
    serviceCategoryName: row.service_category_id ? categoryNameById.get(row.service_category_id) ?? null : null,
    deliveryDate: row.delivery_date,
    outfits: row.outfits,
    picturesTotal: row.pictures_total,
    startedAt: row.created_at,
    history: (log.data ?? []) as BookingDetail['history'],
  };
}

/**
 * Change what a booking says.
 *
 * The notes and the day. The client's own details belong to the client and are
 * changed there; what this changes is the booking.
 *
 * Any of them may be emptied again — a date that turns out to be wrong is
 * worse than no date, and the system should not make somebody keep a thing
 * they know to be untrue.
 *
 * It may be emptied again — a note that turns out to be wrong is worse than
 * no note, and the system should not make somebody keep a thing they know to
 * be untrue.
 */
export async function amendBooking(input: {
  bookingId: string;
  wants?: string | null;
  /**
   * The occasions the booking is for, replacing the recorded ones whole.
   * Undefined leaves them as they are; an explicit list — even empty —
   * is the new whole truth.
   */
  occasions?: BookingOccasion[];
  /**
   * Who from the studio is on it, and what they do if it is not on their
   * record yet. The role is written to the PERSON — it is what they are at
   * the studio, not what they are on this booking.
   */
  crew?: { personId: string }[];
  on?: string | null;
  at?: string | null;
  deliveryDate?: string | null;
  /** Outfits agreed for this booking. Undefined leaves them; null clears them. */
  outfits?: number | null;
  /** Total pictures agreed for this booking. Undefined leaves them; null clears them. */
  picturesTotal?: number | null;
}): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');

  const patch: Record<string, string | number | null> = {};
  if (input.wants !== undefined) patch.wants = input.wants?.trim() || null;
  if (input.on !== undefined) patch.scheduled_for = input.on?.trim() || null;
  if (input.at !== undefined) patch.at = input.at?.trim() || null;
  if (input.deliveryDate !== undefined) {
    const deliveryDate = input.deliveryDate?.trim() || null;
    if (deliveryDate && !validDay(deliveryDate)) throw new Error('Enter a valid delivery date.');
    patch.delivery_date = deliveryDate;
  }
  if (input.outfits !== undefined) patch.outfits = validCount(input.outfits, 'number of outfits');
  if (input.picturesTotal !== undefined) patch.pictures_total = validCount(input.picturesTotal, 'total number of pictures');
  const occasions = input.occasions !== undefined ? normaliseOccasions(input.occasions) : undefined;
  if (Object.keys(patch).length === 0 && occasions === undefined) return;

  /* The same rule the table enforces, said as a sentence. */
  if (patch.at && patch.scheduled_for === null) throw new Error('A time needs a date');

  if (Object.keys(patch).length > 0) {
    const { error } = await db
      .from('bookings')
      .update(patch)
      .eq('id', input.bookingId)
      .eq('studio_id', who.studioId);

    if (error) {
      console.error('Failed to amend the booking:', error);
      throw new Error('Could not save that');
    }
  }

  if (occasions !== undefined) {
    const { error: cleared } = await db.from('booking_occasions')
      .delete()
      .eq('studio_id', who.studioId)
      .eq('booking_id', input.bookingId);
    if (cleared) {
      console.error('Failed to clear the booking occasions:', cleared);
      throw new Error('Could not save that');
    }
    if (occasions.length > 0) {
      const { error: written } = await db.from('booking_occasions').insert(
        occasions.map(({ occasion, occasionOn }, position) => ({
          studio_id: who.studioId,
          booking_id: input.bookingId,
          position,
          occasion,
          occasion_on: occasionOn,
        })),
      );
      if (written) {
        console.error('Failed to write the booking occasions:', written);
        throw new Error('Could not save that');
      }
    }
  }

  await db.from('events').insert({
    studio_id: who.studioId,
    subject_type: 'booking',
    subject_id: input.bookingId,
    action: 'amended',
    actor_id: who.personId,
    payload: {
      ...patch,
      ...(occasions !== undefined
        ? { occasions: occasions.map(({ occasion, occasionOn }) => ({ occasion, occasion_on: occasionOn })) }
        : {}),
    },
  });

  revalidatePath('/');
  revalidatePath('/bookings');
  revalidatePath(`/bookings/${input.bookingId}`);
  revalidatePath('/dashboard');
  revalidatePath('/calendar');
}

/** Set a booking's production stage directly; every stage can follow every other stage. */
export async function changeBookingStage(input: { bookingId: string; stage: BookingStage }): Promise<void> {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  if (!BOOKING_STAGES.some((stage) => stage.value === input.stage)) throw new Error('Select a valid booking stage.');

  const { error } = await db.rpc('change_booking_stage', {
    p_studio_id: who.studioId,
    p_actor_id: who.personId,
    p_booking_id: input.bookingId,
    p_stage: input.stage,
  });
  if (error) {
    if (error.code === 'P0001') throw new Error(error.message);
    console.error('Failed to change the booking stage:', error);
    throw new Error('Could not save the booking stage.');
  }

  revalidatePath('/');
  revalidatePath('/bookings');
  revalidatePath('/bookings/requests');
  revalidatePath(`/bookings/${input.bookingId}`);
  revalidatePath('/dashboard');
}
