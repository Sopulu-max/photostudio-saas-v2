export const BOOKING_FORM_FIELD_TYPES = [
  ['text', 'Short text'],
  ['long_text', 'Long text'],
  ['choice', 'Single choice'],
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
};
export type StaffBookingForm = BookingFormDesign & {
  id: string; revisedAt: string; isStandard: boolean;
};
export type StudioBookingForm = StaffBookingForm & {
  token: string; publishedAt: string | null;
};
export type PublicBookingForm = BookingFormDesign & {
  token: string; revisedAt: string; studioName: string;
};
export type BookingFormSubmission = {
  title: string; answers: { id: string; label: string; type: BookingFormFieldType; value: string }[];
  requestedPackages?: { name: string; quantity: number; unitMinor: number | null; currency: string }[];
};

export function selectedBookingForm(forms: StaffBookingForm[], id: string | null) {
  return forms.find((form) => form.id === id) ?? forms.find((form) => form.isStandard);
}
