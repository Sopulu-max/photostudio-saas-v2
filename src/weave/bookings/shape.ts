import type { AnswerKind } from '@/weave/packages/elements';
import type { BookingFormSubmission } from './formShape';

/**
 * What a booking is, and what the board's columns are.
 *
 * Kept apart from the actions because a `'use server'` module may only export
 * async functions — constants and types have to live where both the server and
 * the browser can read them.
 */

/**
 * Whose move it is. These four are ENGINE KINDS, not studio vocabulary: they
 * are the distinct things this system behaves differently about, which is the
 * only thing that earns a fixed value. A studio naming its own stages on top of
 * them comes later, and each named stage will point at one of these.
 */
export type Turn = 'us' | 'them' | 'scheduled' | 'done';

/** Where the booking is in production. This is freely editable, not a workflow gate. */
export type BookingStage = 'enquiry' | 'booked' | 'selected' | 'editing' | 'completed' | 'delivered';

export const BOOKING_STAGES: { value: BookingStage; label: string }[] = [
  { value: 'enquiry', label: 'Enquiry' },
  { value: 'booked', label: 'Booked' },
  { value: 'selected', label: 'Selected' },
  { value: 'editing', label: 'Editing' },
  { value: 'completed', label: 'Completed' },
  { value: 'delivered', label: 'Delivered' },
];

/**
 * The promised delivery day, said as a statement. The absence is stated —
 * a booking with no promise made yet is ordinary, and saying so is what
 * lets a studio see which bookings still owe the client a date.
 */
export function sayDelivery(deliveryDate: string | null): string {
  if (!deliveryDate) return 'No delivery date set';
  const day = new Date(`${deliveryDate}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
  return `Delivery promised · ${day}`;
}

/** A stage, in the words the picker shows. One mapping, wherever a stage is read. */
export function sayStage(stage: BookingStage): string {
  return BOOKING_STAGES.find((s) => s.value === stage)?.label ?? stage;
}

export const BOOKING_TURNS: { value: Turn; label: string }[] = [
  { value: 'us', label: 'Studio' },
  { value: 'them', label: 'Client' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'done', label: 'Done' },
];

/** Whose move it is, in the words a filter and a row use. One mapping, as sayStage. */
export function sayTurn(turn: Turn): string {
  return BOOKING_TURNS.find((t) => t.value === turn)?.label ?? turn;
}

export const MAX_PACKAGE_QUANTITY = 2_147_483_647;

export type PackageQuantity = { packageId: string; quantity: number };

export type BookingPackage = {
  position: number;
  packageId: string | null;
  name: string;
  quantity: number;
  unitMinor: number | null;
  currency: string;
};

/**
 * One thing a booking is for: the studio's own word for it, and the day that
 * thing itself falls on.
 *
 * Rows on the booking, in the order entered — properties of the work, not a
 * schedule beside it. No crew, no time and no status ride on a row; the day
 * the studio works is the booking's own `on`. A booking may have several:
 * an engagement shoot and the wedding itself are two occasions on one
 * booking, not two bookings.
 */
export type BookingOccasion = {
  /** What it is for, in the studio's own words. Shown exactly as typed. */
  occasion: string | null;
  /** The day the occasion falls on, which is not always the day worked. */
  occasionOn: string | null;
};

/** How many occasions one booking can be for. A cap on rows, not on words. */
export const MAX_BOOKING_OCCASIONS = 20;

/**
 * A booking on the board.
 *
 * The work date is the booking's own again: a column, and exactly one of
 * them. Null is a real state, not a gap — agreed, day not settled.
 */
export type BookingCard = {
  id: string;
  wants: string | null;
  clientName: string | null;
  turn: Turn;
  stage: BookingStage;
  /** What the booking is for, in entered order. Empty when none recorded. */
  occasions: BookingOccasion[];
  on: string | null;
  /** A bare clock time — "14:00:00" — with no date and no zone. */
  at: string | null;
  /** Service domains this booking is for, as configured in Settings. Empty until classified. */
  domainIds: string[];
  domainNames: string[];
  serviceCategoryId: string | null;
  serviceCategoryName: string | null;
  /** The day the studio promises to deliver this job. Null is no promise made yet. */
  deliveryDate: string | null;
  /** Outfits agreed for this booking, as stated. Null until recorded. */
  outfits: number | null;
  /** Total pictures agreed for this booking, as stated. Null until recorded. */
  picturesTotal: number | null;
};

export type BookingListEntry = BookingCard & {
  avatarUrl: string | null;
  /** When the booking was taken. Read only by the register's "recently added" sort. */
  createdAt: string;
};

/**
 * When a booking happens, said as a statement.
 *
 * An absent day is stated rather than left as a gap: a blank where a date
 * belongs reads as a broken page, and "No date set" is something a studio can
 * do something about. A day with no hour is a day, which is a real answer.
 *
 * The clock time is SLICED, never parsed. `at` is `time without time zone` —
 * the string "14:00:00" — and handing that to `new Date()` gives Invalid Date,
 * which is a bug this project has already shipped once.
 */
export function sayWhen(on: string | null, at: string | null): string {
  if (!on) return 'No date set';
  const day = new Date(`${on}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
  return at ? `${day}, ${at.slice(0, 5)}` : day;
}

/**
 * Work that has arrived from outside and not been answered.
 *
 * The same row as a booking — a request IS a booking nobody has agreed to — read
 * differently, because the act it invites is different. A booking is moved along;
 * a request is taken or refused.
 */
export type Request = {
  id: string;
  clientId: string | null;
  wants: string | null;
  packageAnswers: PackageAnswer[];
  formId?: string | null;
  formSubmission?: BookingFormSubmission | null;
  /** The date they asked for. Not a schedule — nothing is in the diary yet. */
  askedFor: string | null;
  askedBy: string | null;
  askedByEmail: string | null;
  requestedAt: string;
  stage: BookingStage;
  /** Where the asker reads the answer. The studio sends them here. */
  token: string | null;
};

export type PendingRequest = Request & {
  packages: BookingPackage[];
  packageRevision: string;
};

/** The wording and reply captured together at submission. */
export type PackageAnswer = {
  questionId: string;
  prompt: string;
  kind: AnswerKind;
  value: string;
};

/**
 * A request, read by the person who made it.
 *
 * The only shape in this system written for somebody who does not work at the
 * studio and has no account. It says what they asked, and what came back.
 */
export type RequestAsAsked = {
  studioName: string;
  studioSlug: string;
  wants: string | null;
  formSubmission: BookingFormSubmission | null;
  askedFor: string | null;
  /** The studio's promised delivery day, once the request is taken. */
  deliveryDate: string | null;
  requestedAt: string;
  answer: 'waiting' | 'taken' | 'turned away';
  answeredAt: string | null;
  answeredWith: string | null;
};

/**
 * A request that has been answered — taken on, or turned away.
 *
 * Kept and read rather than cleared away: what a studio declined, and why, is
 * a thing it has every reason to look back on, and the ones it took are the
 * record of where its work comes from.
 */
export type AnsweredRequest = Request & {
  answer: 'taken' | 'turned away';
  answeredAt: string;
  because: string | null;
};

/** What a studio shows the world at its own address. */
export type StudioFront = {
  studioId: string;
  name: string;
  slug: string;
};

/**
 * Said plainly, because a count beside a label is not a reading.
 * Nothing waiting is worth saying too — silence reads as a broken page.
 */
export function sayRequests(waiting: Request[]): string {
  if (waiting.length === 0) return 'No pending requests.';
  if (waiting.length === 1) return '1 request awaiting a response.';
  return `${waiting.length} requests awaiting a response.`;
}

/**
 * What a booking is for, and when each occasion itself is.
 *
 * An occasion's day is said only when it differs from the work day. A studio
 * that shoots a wedding on the day of the wedding does not need to be told
 * twice, and a reading that repeats what is already on the line beside it
 * informs nobody. Several occasions read in entered order.
 */
export function sayOccasion(occasions: BookingOccasion[], on: string | null): string | null {
  const said = occasions.flatMap(({ occasion, occasionOn }) => {
    const day = occasionOn && occasionOn !== on
      ? new Date(`${occasionOn}T00:00:00`).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
      : null;

    /* The studio's own word, never re-cased and never truncated. */
    if (occasion && day) return [`${occasion}, ${day}`];
    if (occasion) return [occasion];
    return day ? [day] : [];
  });
  return said.length ? said.join(' · ') : null;
}

/** The occasion words alone, in entered order, or null when none recorded. */
export function occasionWords(occasions: BookingOccasion[]): string | null {
  const words = occasions.flatMap(({ occasion }) => occasion?.trim() ? [occasion] : []);
  return words.length ? words.join(' · ') : null;
}

/**
 * An occasion as a grouping key: trimmed, lower-cased, spaces collapsed.
 *
 * Occasions are the studio's own free words, never a fixed list — but
 * "Wedding" and "wedding " are plainly the same type of occasion, and
 * counting them apart would split one fact into two. The key merges them;
 * the label shown is the studio's most-used spelling (see groupOccasions).
 * Absent occasions key to the empty string.
 */
export function occasionKey(occasion: string | null): string {
  return occasion?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';
}

/**
 * The types one booking is for, as keys — each named type once, however many
 * dated occasions carry it. A booking with no word recorded keys to the
 * empty key, which is how the register names that absence.
 */
export function occasionKeysOf(occasions: BookingOccasion[]): string[] {
  const keys = [...new Set(
    occasions.flatMap(({ occasion }) => occasion?.trim() ? [occasionKey(occasion)] : []),
  )];
  return keys.length ? keys : [''];
}

export type OccasionCount = { key: string; label: string; count: number };

/**
 * Bookings counted by type of occasion, most-booked first.
 *
 * Bookings with no occasion recorded are not a type and are left out —
 * callers that need that absence count it beside this, as the bookings
 * register does with its "No occasion given" facet.
 */
export function groupOccasions(rows: { occasions: BookingOccasion[] }[]): OccasionCount[] {
  const groups = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const row of rows) {
    /* One booking counts once per type, however many occasions carry it. */
    const seen = new Set<string>();
    for (const { occasion } of row.occasions) {
      const label = occasion?.trim() ?? '';
      if (!label || seen.has(occasionKey(occasion))) continue;
      seen.add(occasionKey(occasion));
      let group = groups.get(occasionKey(occasion));
      if (!group) {
        group = { count: 0, spellings: new Map() };
        groups.set(occasionKey(occasion), group);
      }
      group.count += 1;
      group.spellings.set(label, (group.spellings.get(label) ?? 0) + 1);
    }
  }

  return [...groups.entries()]
    .map(([key, group]) => {
      let label = key;
      let best = 0;
      for (const [spelling, n] of group.spellings) {
        if (n > best) { best = n; label = spelling; }
      }
      return { key, label, count: group.count };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * What the studio holds, said as a statement.
 *
 * Leads with the absence when there is one. A booking agreed and never given
 * a day is the thing somebody can act on this minute; the next date is only
 * reassurance, and a count on its own is not a reading at all.
 */
export function sayHeld(ahead: BookingCard[], before: number): string {
  if (ahead.length === 0 && before === 0) return 'No bookings.';
  if (ahead.length === 0) {
    return `Nothing ahead, ${before} ${before === 1 ? 'booking' : 'bookings'} behind.`;
  }

  const held = `${ahead.length} ${ahead.length === 1 ? 'booking' : 'bookings'} ahead`;
  const loose = ahead.filter((b) => b.on === null).length;
  if (loose > 0) return `${held}, ${loose} without a date.`;

  const next = ahead.find((b) => b.on !== null)?.on;
  if (!next) return `${held}.`;
  const when = new Date(`${next}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long',
  });
  return `${held}, next on ${when}.`;
}

/**
 * Outfits and pictures agreed for a booking, said as one statement — or
 * nothing, when neither was recorded. Counted plainly, in the studio's
 * numbers, not padded into a sentence about them.
 */
export function sayCounts(outfits: number | null, picturesTotal: number | null): string | null {
  const said = [
    outfits !== null ? `${outfits} ${outfits === 1 ? 'outfit' : 'outfits'}` : null,
    picturesTotal !== null ? `${picturesTotal} ${picturesTotal === 1 ? 'picture' : 'pictures'}` : null,
  ].filter(Boolean);
  return said.length ? said.join(' · ') : null;
}

/** Earlier work, said only when there is some. */
export function sayBefore(n: number): string | null {
  if (n === 0) return null;
  return `${n} earlier ${n === 1 ? 'booking' : 'bookings'}`;
}
