'use client';

import { useId } from 'react';
import { SuggestedText } from './SuggestedText';
import { MAX_BOOKING_OCCASIONS, type BookingOccasion } from '@/weave/bookings/shape';

/** One editable occasion row: the studio's word and its own day, as typed. */
export type BookingOccasionDraft = { occasion: string; occasionOn: string };

export function blankOccasion(): BookingOccasionDraft {
  return { occasion: '', occasionOn: '' };
}

/** The rows as a save writes them: blank rows dropped, words trimmed. */
export function writtenOccasions(rows: readonly BookingOccasionDraft[]): BookingOccasion[] {
  return rows.flatMap(({ occasion, occasionOn }) => {
    const word = occasion.trim() || null;
    const day = occasionOn.trim() || null;
    return word || day ? [{ occasion: word, occasionOn: day }] : [];
  });
}

/**
 * The occasions a booking is for, one word and one day per row.
 *
 * Starts from one row and grows by explicit addition, so an ordinary booking
 * reads exactly as it always did. Suggestions are suggestions only — the
 * word is free text, shown exactly as typed.
 */
export function BookingOccasionFields({ value, suggestions, disabled, onChange, hint, compact = false }: {
  value: BookingOccasionDraft[];
  suggestions: string[];
  disabled?: boolean;
  onChange: (next: BookingOccasionDraft[]) => void;
  hint?: string;
  compact?: boolean;
}) {
  const ids = useId();
  const update = (index: number, patch: Partial<BookingOccasionDraft>) => {
    onChange(value.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };
  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
  };

  return (
    <div className="q-stack q-stack-sm">
      {value.map((row, index) => (
        <div className="q-occasion-row" key={index}>
          <SuggestedText
            label="Occasion" placeholder="Search or enter an occasion" suggestions={suggestions}
            value={row.occasion} disabled={disabled}
            onChange={(next) => update(index, { occasion: next })}
          />
          <label className="q-auth-field">
            <span className="q-label">Occasion date</span>
            <input
              id={`${ids}-${index}`}
              className={compact ? 'q-input q-input-sm' : 'q-input'} type="date"
              value={row.occasionOn} disabled={disabled}
              onChange={(event) => update(index, { occasionOn: event.target.value })}
            />
            {hint && index === 0 && <span className="q-auth-hint">{hint}</span>}
          </label>
          {value.length > 1 && (
            <button
              type="button" className="q-btn q-btn-ghost q-btn-sm q-occasion-remove"
              disabled={disabled} onClick={() => remove(index)}
            >
              Remove occasion
            </button>
          )}
        </div>
      ))}
      {value.length < MAX_BOOKING_OCCASIONS && (
        <div>
          <button
            type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={disabled}
            onClick={() => onChange([...value, blankOccasion()])}
          >
            Add occasion
          </button>
        </div>
      )}
    </div>
  );
}
