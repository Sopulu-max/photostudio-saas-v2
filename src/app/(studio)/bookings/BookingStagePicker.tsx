'use client';

import { useState, useTransition } from 'react';
import { changeBookingStage } from '@/weave/bookings/actions';
import { BOOKING_STAGES, type BookingStage } from '@/weave/bookings/shape';

export function BookingStagePicker({ bookingId, stage, compact = false }: {
  bookingId: string;
  stage: BookingStage;
  compact?: boolean;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState(stage);
  const [working, start] = useTransition();

  return (
    <label className={compact ? 'q-booking-stage-picker q-booking-stage-picker-compact' : 'q-field q-booking-stage-picker'} data-status={status}>
      {!compact && <span className="q-label">Status</span>}
      <span className="q-booking-status-dot" aria-hidden="true" />
      <select
        className="q-input q-input-sm q-booking-status-select"
        aria-label="Booking status"
        value={status}
        disabled={working}
        onChange={(event) => {
          const next = event.target.value as BookingStage;
          setProblem(null);
          setStatus(next);
          start(async () => {
            try {
              await changeBookingStage({ bookingId, stage: next });
            } catch (error) {
              setStatus(stage);
              setProblem(error instanceof Error ? error.message : 'Could not save the booking status.');
            }
          });
        }}
      >
        {BOOKING_STAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      {problem && <span className="q-meta-sm" role="alert">{problem}</span>}
    </label>
  );
}
