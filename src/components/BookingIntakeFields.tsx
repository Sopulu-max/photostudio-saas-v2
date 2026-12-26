import { Fragment, type ReactNode } from 'react';
import {
  MAX_BOOKING_FORM_ANSWER, bookingFormBlockOrder,
  type BookingFormDesign, type BookingFormField,
} from '@/weave/bookings/formShape';

/**
 * A booking form, asked in the order its builder arranged: contact fields,
 * then the blocks — preferred date, notes, the studio's own questions,
 * scheduled/delivery (internal), occasions, counts, packages, service —
 * each rendered where the design puts it. Callers supply the blocks that
 * need their own state (occasions editor, package picker, service choice);
 * a block with no supplier simply asks nothing.
 */
export function BookingIntakeFields({ design, clientFields, disabled, draft, draftKey, includeDetails = true, scheduledFields, deliveryFields, occasionsFields, outfitsFields, picturesFields, packagesFields, serviceFields }: {
  design: Pick<BookingFormDesign, 'askDate' | 'askDetails' | 'askPackages' | 'fields' | 'askPhone' | 'askScheduled' | 'askDelivery' | 'askOccasions' | 'askOutfits' | 'askPictures' | 'blockOrder'>;
  clientFields?: ReactNode;
  disabled?: boolean;
  draft?: { preferredDate: string; details: string; answers: Record<string, string> };
  draftKey?: string;
  includeDetails?: boolean;
  /** Internal-only blocks: the confirmed scheduled day/time and the promised delivery day. */
  scheduledFields?: ReactNode;
  deliveryFields?: ReactNode;
  occasionsFields?: ReactNode;
  outfitsFields?: ReactNode;
  picturesFields?: ReactNode;
  packagesFields?: ReactNode;
  serviceFields?: ReactNode;
}) {
  const fieldById = new Map(design.fields.map((field) => [field.id, field] as const));

  function renderField(field: BookingFormField) {
    if (field.type === 'checkbox') {
      const chosen = new Set((draft?.answers[field.id] ?? '').split(' · ').filter(Boolean));
      return (
        <fieldset className="q-auth-field">
          <legend className="q-label">{field.label || 'Question'}</legend>
          <span className="q-row q-row-sm" role="group" aria-label={field.label || 'Question'}>
            {field.options.filter(Boolean).map((option) => (
              <label key={option} className="q-text-body">
                <input
                  type="checkbox" name={field.id} value={option}
                  defaultChecked={chosen.has(option)} disabled={disabled}
                />{' '}
                {option}
              </label>
            ))}
          </span>
        </fieldset>
      );
    }
    return (
      <label className="q-auth-field">
        <span className="q-label">{field.label || 'Question'}</span>
        {field.type === 'choice' ? (
          <select className="q-input" name={field.id} defaultValue={draft?.answers[field.id] ?? ''} required={field.required} disabled={disabled}>
            <option value="">Select an option</option>
            {field.options.filter(Boolean).map((option, index) => <option key={index} value={option}>{option}</option>)}
          </select>
        ) : field.type === 'long_text' ? (
          <textarea className="q-input" name={field.id} rows={3} maxLength={MAX_BOOKING_FORM_ANSWER}
            defaultValue={draft?.answers[field.id]} required={field.required} disabled={disabled} />
        ) : (
          <input className="q-input" name={field.id} type={field.type}
            maxLength={field.type === 'text' ? MAX_BOOKING_FORM_ANSWER : undefined}
            step={field.type === 'number' ? 'any' : undefined} defaultValue={draft?.answers[field.id]}
            required={field.required} disabled={disabled} />
        )}
      </label>
    );
  }

  const blocks: Record<string, ReactNode> = {
    /* Phone lives in the contact block above when the default contact fields are used. */
    phone: null,
    preferredDate: design.askDate ? (
      <label className="q-auth-field">
        <span className="q-label">Preferred date</span>
        <input className="q-input" name="preferredDate" type="date" defaultValue={draft?.preferredDate} disabled={disabled} />
      </label>
    ) : null,
    notes: includeDetails && design.askDetails ? (
      <label className="q-auth-field">
        <span className="q-label">Notes</span>
        <textarea className="q-input" name="details" rows={3} maxLength={MAX_BOOKING_FORM_ANSWER}
          defaultValue={draft?.details} disabled={disabled} />
      </label>
    ) : null,
    scheduled: scheduledFields ?? null,
    delivery: deliveryFields ?? null,
    occasions: occasionsFields ?? null,
    outfits: outfitsFields ?? null,
    pictures: picturesFields ?? null,
    packages: packagesFields ?? null,
    service: serviceFields ?? null,
  };

  return (
    <div className="q-booking-intake-fields">
      {clientFields ?? <>
        <label className="q-auth-field">
          <span className="q-label">Name</span>
          <input className="q-input" name="name" autoComplete="name" maxLength={160} required disabled={disabled} />
        </label>
        <label className="q-auth-field">
          <span className="q-label">Email</span>
          <input className="q-input" name="email" type="email" autoComplete="email" maxLength={254} disabled={disabled} />
        </label>
        {design.askPhone && (
          <label className="q-auth-field">
            <span className="q-label">Phone</span>
            <input className="q-input" name="phone" type="tel" autoComplete="tel" maxLength={64} disabled={disabled} />
          </label>
        )}
      </>}
      <Fragment key={draftKey}>
        {bookingFormBlockOrder(design).map((key) => (
          <Fragment key={key}>
            {fieldById.has(key) ? renderField(fieldById.get(key)!) : blocks[key]}
          </Fragment>
        ))}
      </Fragment>
    </div>
  );
}
