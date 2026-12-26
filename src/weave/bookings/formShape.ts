export const BOOKING_FORM_FIELD_TYPES = [
  ['text', 'Short text'],
  ['long_text', 'Long text'],
  ['choice', 'Single choice'],
  ['checkbox', 'Checkbox'],
  ['date', 'Date'],
  ['number', 'Number'],
] as const;

export const MAX_BOOKING_FORM_FIELDS = 20;
export const MAX_BOOKING_FORM_ANSWER = 2000;
export const BOOKING_FORM_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export type BookingFormFieldType = (typeof BOOKING_FORM_FIELD_TYPES)[number][0];
export type BookingFormField = {
  id: string; label: string; type: BookingFormFieldType; required: boolean; options: string[];
};
export type BookingFormDesign = {
  title: string; introduction: string; askDate: boolean; askDetails: boolean; askPackages: boolean; fields: BookingFormField[];
  /**
   * The internal form's standard fields. One design serves both doors: a
   * client fills the public link, staff fill the same form when taking a
   * booking. Phone, occasions and the agreed counts are asked either way;
   * the confirmed scheduled day/time and the promised delivery day are
   * internal-only — a client asks for a day, the studio confirms one.
   */
  askPhone?: boolean;
  askScheduled?: boolean;
  askDelivery?: boolean;
  askOccasions?: boolean;
  askOutfits?: boolean;
  askPictures?: boolean;
  /**
   * The order the form's blocks are asked in, as a builder arranges them:
   * standard field keys (see BOOKING_FORM_STANDARD_FIELDS) interleaved with
   * custom question ids. Absent or empty reads in the classic order —
   * contact, preferred date, notes, questions, scheduled/delivery,
   * occasions, counts, packages, service.
   */
  blockOrder?: string[];
};

/** The standard blocks a builder can add to a form, in classic order. */
export const BOOKING_FORM_STANDARD_FIELDS = [
  ['phone', 'Phone'],
  ['preferredDate', 'Preferred date'],
  ['notes', 'Notes'],
  ['scheduled', 'Scheduled date & time'],
  ['delivery', 'Delivery date'],
  ['occasions', 'Occasions'],
  ['outfits', 'Outfits'],
  ['pictures', 'Pictures total'],
  ['packages', 'Packages'],
  ['service', 'Service'],
] as const;

export type BookingFormStandardField = (typeof BOOKING_FORM_STANDARD_FIELDS)[number][0];

/** The blocks a design asks for, in the order they should be rendered. */
export function bookingFormBlockOrder(design: Pick<BookingFormDesign,
  'fields' | 'askDate' | 'askDetails' | 'askPackages' | 'askPhone' | 'askScheduled' | 'askDelivery' | 'askOccasions' | 'askOutfits' | 'askPictures' | 'blockOrder'>): string[] {
  const derived: string[] = [];
  if (design.askPhone) derived.push('phone');
  if (design.askDate) derived.push('preferredDate');
  if (design.askDetails) derived.push('notes');
  for (const field of design.fields) derived.push(field.id);
  if (design.askScheduled) derived.push('scheduled');
  if (design.askDelivery) derived.push('delivery');
  if (design.askOccasions) derived.push('occasions');
  if (design.askOutfits) derived.push('outfits');
  if (design.askPictures) derived.push('pictures');
  if (design.askPackages) derived.push('packages');
  derived.push('service');

  if (!design.blockOrder?.length) return derived;
  const wanted = new Set<string>();
  const ordered = design.blockOrder.filter((key) => {
    if (wanted.has(key) || !derived.includes(key)) return false;
    wanted.add(key);
    return true;
  });
  /* Blocks added outside the builder still belong somewhere — at their
   * classic place among themselves, after the arranged ones. Service is
   * the exception: absent from an explicit order means removed. */
  for (const key of derived) {
    if (key !== 'service' && !wanted.has(key)) ordered.push(key);
  }
  return ordered;
}
/**
 * The domains this form exists for, bound in Settings vocabulary — not part
 * of the design a client answers. A booking born from the form inherits the
 * binding; editing it later never rewrites bookings already taken.
 */
export type StaffBookingForm = BookingFormDesign & {
  id: string; revisedAt: string; isStandard: boolean;
  domainIds: string[]; serviceCategoryId: string | null;
};
export type StudioBookingForm = StaffBookingForm & {
  token: string; publishedAt: string | null;
};
export type PublicBookingForm = BookingFormDesign & {
  token: string; revisedAt: string; studioName: string;
  /** The domains this form takes bookings for. The client says which one or both. */
  domains: { id: string; name: string }[];
  serviceCategoryId: string | null;
};
export type BookingFormSubmission = {
  title: string; answers: { id: string; label: string; type: BookingFormFieldType; value: string }[];
  requestedPackages?: { name: string; quantity: number; unitMinor: number | null; currency: string }[];
};

export function selectedBookingForm(forms: StaffBookingForm[], id: string | null) {
  return forms.find((form) => form.id === id) ?? forms.find((form) => form.isStandard);
}
