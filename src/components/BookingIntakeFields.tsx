import { Fragment, type ReactNode } from 'react';
import { MAX_BOOKING_FORM_ANSWER, type BookingFormDesign } from '@/weave/bookings/formShape';

export function BookingIntakeFields({ design, clientFields, disabled, draft, draftKey, includeDetails = true, internalFields, occasionsFields, countFields }: {
  design: Pick<BookingFormDesign, 'askDate' | 'askDetails' | 'fields' | 'askPhone' | 'askOccasions' | 'askOutfits' | 'askPictures'>;
  clientFields?: ReactNode;
  disabled?: boolean;
  draft?: { preferredDate: string; details: string; answers: Record<string, string> };
  draftKey?: string;
  /** Staff booking takes notes with the rest of the booking setup, not client contact fields. */
  includeDetails?: boolean;
  /** Internal-only standard fields (scheduled day/time, delivery day), caller-gated by the design. */
  internalFields?: ReactNode;
  /** Occasions editor, shown when the form asks for occasions. */
  occasionsFields?: ReactNode;
  /** Outfits/pictures counts, shown when the form asks for either. */
  countFields?: ReactNode;
}) {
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
        {design.askDate && <label className="q-auth-field">
          <span className="q-label">Preferred date</span>
          <input className="q-input" name="preferredDate" type="date" defaultValue={draft?.preferredDate} disabled={disabled} />
        </label>}
        {includeDetails && design.askDetails && <label className="q-auth-field">
          <span className="q-label">Notes</span>
          <textarea className="q-input" name="details" rows={3} maxLength={MAX_BOOKING_FORM_ANSWER}
            defaultValue={draft?.details} disabled={disabled} />
        </label>}
        {design.fields.map((field) => (
          <label className="q-auth-field" key={field.id}>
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
        ))}
        {internalFields}
        {design.askOccasions && occasionsFields}
        {(design.askOutfits || design.askPictures) && countFields}
      </Fragment>
    </div>
  );
}
