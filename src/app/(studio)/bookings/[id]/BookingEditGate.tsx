'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type BookingEditContextValue = {
  editing: boolean;
  beginEditing: () => void;
  endEditing: () => void;
};

const BookingEditContext = createContext<BookingEditContextValue>({
  editing: false,
  beginEditing: () => undefined,
  endEditing: () => undefined,
});

/**
 * The one edit state for a booking's recorded facts.
 *
 * Booking detail sections read this context instead of owning separate
 * edit switches. The header is the only place that opens editing; Save or
 * Cancel inside the amend card closes it again.
 */
export function BookingEditProvider({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const beginEditing = useCallback(() => setEditing(true), []);
  const endEditing = useCallback(() => setEditing(false), []);

  return (
    <BookingEditContext.Provider value={{ editing, beginEditing, endEditing }}>
      {children}
    </BookingEditContext.Provider>
  );
}

export function useBookingEdit() {
  return useContext(BookingEditContext);
}

export function BookingEditButton() {
  const { editing, beginEditing } = useBookingEdit();

  if (editing) return <span className="q-meta-sm">Editing</span>;

  return (
    <button
      type="button"
      className="q-btn q-btn-secondary q-btn-sm"
      onClick={beginEditing}
    >
      Edit booking
    </button>
  );
}
