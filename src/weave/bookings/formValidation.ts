import {
  BOOKING_FORM_FIELD_TYPES, BOOKING_FORM_ID, MAX_BOOKING_FORM_ANSWER, MAX_BOOKING_FORM_FIELDS,
  type BookingFormDesign, type BookingFormField, type BookingFormSubmission,
} from './formShape';

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validFormDesign(input: BookingFormDesign): BookingFormDesign {
  const title = input.title.trim();
  const introduction = input.introduction.trim();
  if (!title || title.length > 120) throw new Error('Enter a form name of up to 120 characters.');
  if (introduction.length > 1800) throw new Error('Keep the introduction under 1,800 characters.');
  if (!Array.isArray(input.fields) || input.fields.length > MAX_BOOKING_FORM_FIELDS) {
    throw new Error('A booking form can have up to 20 custom questions.');
  }
  const ids = new Set<string>();
  const fields = input.fields.map((field, index) => {
    const label = field.label.trim();
    if (!label || label.length > 160) throw new Error(`Enter a label of up to 160 characters for question ${index + 1}.`);
    if (!BOOKING_FORM_ID.test(field.id) || ids.has(field.id) || !BOOKING_FORM_FIELD_TYPES.some(([type]) => type === field.type)) {
      throw new Error('One of the questions is invalid.');
    }
    ids.add(field.id);
    const options = field.type === 'choice' ? field.options.map((option) => option.trim()).filter(Boolean) : [];
    if (field.type === 'choice' && (options.length < 2 || options.length > 16
      || new Set(options.map((option) => option.toLowerCase())).size !== options.length
      || options.some((option) => option.length > 100))) {
      throw new Error(`Enter 2–16 distinct options of up to 100 characters for “${label}”.`);
    }
    return { id: field.id, label, type: field.type, required: field.required === true, options };
  });
  return {
    title, introduction, askDate: input.askDate === true, askDetails: input.askDetails === true,
    askPackages: input.askPackages === true, fields,
  };
}

export function validFormResponse(form: BookingFormDesign, input: {
  name: string; email: string | null; details: string; preferredDate: string; answers: Record<string, string>;
}) {
  const name = input.name.trim();
  const email = input.email?.trim().toLowerCase() || null;
  if (!name || name.length > 160) throw new Error('Enter a name of up to 160 characters.');
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new Error('Enter a valid email address.');
  }
  return { name, email, ...captureBookingFormResponse(form, input) };
}

export function captureBookingFormResponse(form: Pick<BookingFormDesign, 'askDetails' | 'askDate' | 'fields'>, input: {
  details?: string; preferredDate?: string; answers: Record<string, string>;
}) {
  const details = form.askDetails ? input.details?.trim() || null : null;
  if (details && details.length > MAX_BOOKING_FORM_ANSWER) throw new Error('Keep the details under 2,000 characters.');
  const preferredDate = form.askDate ? input.preferredDate?.trim() || null : null;
  if (preferredDate && !validDate(preferredDate)) throw new Error('Enter a valid preferred date.');

  return { details, preferredDate, answers: captureBookingFormAnswers(form.fields, input.answers) };
}

function captureBookingFormAnswers(fields: BookingFormField[], input: Record<string, string>) {
  const answers: BookingFormSubmission['answers'] = [];
  for (const field of fields) {
    const answer = input[field.id];
    const value = typeof answer === 'string' ? answer.trim() : '';
    if (!value) {
      if (field.required) throw new Error(`Answer “${field.label}” before submitting.`);
      continue;
    }
    if (value.length > MAX_BOOKING_FORM_ANSWER
      || (field.type === 'choice' && !field.options.includes(value))
      || (field.type === 'date' && !validDate(value))
      || (field.type === 'number' && (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(Number(value))))) {
      throw new Error(`Enter a valid answer for “${field.label}”.`);
    }
    answers.push({ id: field.id, label: field.label, type: field.type, value });
  }
  return answers;
}
