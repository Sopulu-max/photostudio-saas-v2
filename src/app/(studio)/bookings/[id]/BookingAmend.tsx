'use client';

import { useState, useTransition } from 'react';
import { BookingOccasionFields, blankOccasion, writtenOccasions } from '@/components/BookingOccasionFields';
import { amendBooking, type BookingDetail } from '@/weave/bookings/actions';
import { sayCounts, sayDelivery, sayOccasion, sayStage, sayWhen } from '@/weave/bookings/shape';
import { BookingStagePicker } from '../BookingStagePicker';
import { useBookingEdit } from './BookingEditGate';

/**
 * The booking's recorded facts.
 *
 * They are read-only until the header's single Edit booking action opens
 * this card. Saving writes the whole amend payload through amendBooking;
 * Cancel restores the recorded values locally and closes editing.
 */
export function BookingAmend({ booking, occasions }: { booking: BookingDetail; occasions: string[] }) {
  const { editing, endEditing } = useBookingEdit();
  const [wants, setWants] = useState(booking.wants ?? '');
  const [occasionRows, setOccasionRows] = useState(
    () => (booking.occasions.length > 0
      ? booking.occasions.map(({ occasion, occasionOn }) => ({ occasion: occasion ?? '', occasionOn: occasionOn ?? '' }))
      : [blankOccasion()]),
  );
  const [on, setOn] = useState(booking.on ?? '');
  /* Sliced to HH:MM — an <input type="time"> will not take "14:00:00". */
  const [at, setAt] = useState(booking.at?.slice(0, 5) ?? '');
  const [deliveryDate, setDeliveryDate] = useState(booking.deliveryDate ?? '');
  const [outfits, setOutfits] = useState(booking.outfits === null ? '' : String(booking.outfits));
  const [picturesTotal, setPicturesTotal] = useState(booking.picturesTotal === null ? '' : String(booking.picturesTotal));
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [editingFor, setEditingFor] = useState(booking.id);

  if (editing && editingFor !== booking.id) {
    setEditingFor(booking.id);
    setWants(booking.wants ?? '');
    setOccasionRows(
      booking.occasions.length > 0
        ? booking.occasions.map(({ occasion, occasionOn }) => ({ occasion: occasion ?? '', occasionOn: occasionOn ?? '' }))
        : [blankOccasion()],
    );
    setOn(booking.on ?? '');
    setAt(booking.at?.slice(0, 5) ?? '');
    setDeliveryDate(booking.deliveryDate ?? '');
    setOutfits(booking.outfits === null ? '' : String(booking.outfits));
    setPicturesTotal(booking.picturesTotal === null ? '' : String(booking.picturesTotal));
    setProblem(null);
  }

  const restoreRecorded = () => {
    setWants(booking.wants ?? '');
    setOccasionRows(
      booking.occasions.length > 0
        ? booking.occasions.map(({ occasion, occasionOn }) => ({ occasion: occasion ?? '', occasionOn: occasionOn ?? '' }))
        : [blankOccasion()],
    );
    setOn(booking.on ?? '');
    setAt(booking.at?.slice(0, 5) ?? '');
    setDeliveryDate(booking.deliveryDate ?? '');
    setOutfits(booking.outfits === null ? '' : String(booking.outfits));
    setPicturesTotal(booking.picturesTotal === null ? '' : String(booking.picturesTotal));
    setProblem(null);
  };

  const recordedOccasions = writtenOccasions(
    booking.occasions.map(({ occasion, occasionOn }) => ({ occasion: occasion ?? '', occasionOn: occasionOn ?? '' })),
  );
  const unsaved = wants !== (booking.wants ?? '')
    || JSON.stringify(writtenOccasions(occasionRows)) !== JSON.stringify(recordedOccasions)
    || on !== (booking.on ?? '')
    || at !== (booking.at?.slice(0, 5) ?? '')
    || deliveryDate !== (booking.deliveryDate ?? '')
    || outfits !== (booking.outfits === null ? '' : String(booking.outfits))
    || picturesTotal !== (booking.picturesTotal === null ? '' : String(booking.picturesTotal));

  const save = () => {
    setProblem(null);
    start(async () => {
      try {
        await amendBooking({
          bookingId: booking.id,
          wants,
          occasions: writtenOccasions(occasionRows),
          on: on || null,
          at: at || null,
          deliveryDate: deliveryDate || null,
          outfits: outfits.trim() ? Number(outfits) : null,
          picturesTotal: picturesTotal.trim() ? Number(picturesTotal) : null,
        });
        endEditing();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'Could not save that');
      }
    });
  };

  const cancel = () => {
    restoreRecorded();
    endEditing();
  };

  if (!editing) {
    return (
      <section className="q-card q-stack q-stack-sm" aria-labelledby="booking-amend-heading">
        <h2 id="booking-amend-heading" className="q-section-title">Booking details</h2>

        <div className="q-field">
          <span className="q-label">Date</span>
          <p className="q-meta">{sayWhen(booking.on, booking.at)}</p>
        </div>

        <div className="q-field">
          <span className="q-label">Occasions</span>
          <p className="q-meta">{sayOccasion(booking.occasions, booking.on) ?? 'No occasions recorded'}</p>
        </div>

        <div className="q-field">
          <span className="q-label">Delivery date</span>
          <p className="q-meta">{sayDelivery(booking.deliveryDate)}</p>
        </div>

        <div className="q-field">
          <span className="q-label">Number of outfits</span>
          <p className="q-meta">{booking.outfits === null ? 'Not recorded' : booking.outfits}</p>
        </div>

        <div className="q-field">
          <span className="q-label">Total number of pictures</span>
          <p className="q-meta">{booking.picturesTotal === null ? 'Not recorded' : booking.picturesTotal}</p>
        </div>

        <div className="q-field">
          <span className="q-label">Notes</span>
          <p className="q-meta">{booking.wants ?? 'No notes.'}</p>
        </div>

        <div className="q-field">
          <span className="q-label">Status</span>
          <p className="q-meta">{sayStage(booking.stage)}</p>
        </div>

        {sayCounts(booking.outfits, booking.picturesTotal) && (
          <p className="q-meta-sm">{sayCounts(booking.outfits, booking.picturesTotal)}</p>
        )}
      </section>
    );
  }

  return (
    <section className="q-card q-stack q-stack-sm" aria-labelledby="booking-amend-heading">
      <div className="q-row q-row-between">
        <h2 id="booking-amend-heading" className="q-section-title">Booking details</h2>
        <span className="q-meta-sm">Editing</span>
      </div>

      <div className="q-field">
        <label className="q-label" htmlFor="on">Date</label>
        <input
          className="q-input q-input-sm q-dashboard-target"
          id="on"
          type="date"
          value={on}
          onChange={(e) => { setOn(e.target.value); setProblem(null); }}
          disabled={working}
        />
      </div>

      <div className="q-field">
        <label className="q-label" htmlFor="at">Time</label>
        <input
          className="q-input q-input-sm" id="at" type="time" value={at}
          onChange={(e) => { setAt(e.target.value); setProblem(null); }}
          disabled={working}
        />
      </div>

      <BookingOccasionFields
        compact value={occasionRows} suggestions={occasions} disabled={working}
        onChange={(next) => { setOccasionRows(next); setProblem(null); }}
      />

      <div className="q-field">
        <label className="q-label" htmlFor="deliveryDate">Delivery date</label>
        <input
          className="q-input q-input-sm" id="deliveryDate" type="date" value={deliveryDate}
          onChange={(e) => { setDeliveryDate(e.target.value); setProblem(null); }}
          disabled={working}
        />
      </div>

      <div className="q-field">
        <label className="q-label" htmlFor="outfits">Number of outfits</label>
        <input
          className="q-input q-input-sm" id="outfits" type="number" min="0" step="1" inputMode="numeric"
          value={outfits} placeholder="Not recorded"
          onChange={(e) => { setOutfits(e.target.value); setProblem(null); }}
          disabled={working}
        />
      </div>

      <div className="q-field">
        <label className="q-label" htmlFor="picturesTotal">Total number of pictures</label>
        <input
          className="q-input q-input-sm" id="picturesTotal" type="number" min="0" step="1" inputMode="numeric"
          value={picturesTotal} placeholder="Not recorded"
          onChange={(e) => { setPicturesTotal(e.target.value); setProblem(null); }}
          disabled={working}
        />
      </div>

      <div className="q-field">
        <label className="q-label" htmlFor="wants">Notes</label>
        <input
          className="q-input"
          id="wants"
          value={wants}
          onChange={(e) => setWants(e.target.value)}
          placeholder="In your own words"
          disabled={working}
        />
      </div>

      <BookingStagePicker bookingId={booking.id} stage={booking.stage} />

      <div className="q-row q-row-between">
        <span className="q-meta">
          {working ? 'Saving' : unsaved ? 'Not saved yet' : 'Saved'}
        </span>
        <span className="q-row q-row-sm">
          <button
            type="button"
            className="q-btn q-btn-ghost q-btn-sm"
            onClick={cancel}
            disabled={working}
          >
            Cancel
          </button>
          <button
            className="q-btn q-btn-primary q-btn-sm"
            type="button"
            onClick={save}
            disabled={working || !unsaved}
          >
            Save
          </button>
        </span>
      </div>

      {problem && <p className="q-meta" role="alert">{problem}</p>}
    </section>
  );
}
