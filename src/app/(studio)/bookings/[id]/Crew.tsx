'use client';

import { useState, useTransition } from 'react';
import { BookingCrewPicker } from '@/components/BookingCrewPicker';
import { PositionTag, positionTintMap, tintForPosition } from '@/components/PositionTag';
import {
  putOnBooking, takeOffBooking, type Mate, type OnIt,
} from '@/weave/crew/actions';
import { sayCrew } from '@/weave/crew/shape';

/**
 * Who is on this booking, changed where the booking is.
 *
 * Added one at a time behind a button: somebody is on a booking AS something,
 * and a row of names to press cannot carry the second fact.
 *
 * WHAT THEY DO IS THE PERSON'S POSITION, not this booking's. It is read
 * off their record and shown; changing it happens in Team, where the
 * position lives — never typed into a booking form.
 *
 * The heading is the reading. A label saying "Team" over a list of names
 * would be covering for a reading that did not announce itself.
 */
export function Crew({ bookingId, onIt, team: roster }: {
  bookingId: string;
  onIt: OnIt[];
  /** Everybody who works here, so somebody can be added to it. */
  team: Mate[];
}) {
  const [crew, setCrew] = useState(onIt);
  const tints = positionTintMap([...roster, ...crew]);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  const add = (mate: Mate) => {
    setProblem(null);
    /* Shown at once, and taken back off if the server refuses it. */
    setCrew((was) => [...was, mate]);

    start(async () => {
      try {
        await putOnBooking({ bookingId, personId: mate.personId });
      } catch (err) {
        setCrew((was) => was.filter((c) => c.personId !== mate.personId));
        setProblem(err instanceof Error ? err.message : 'Could not do that');
      }
    });
  };

  const remove = (mate: OnIt) => {
    setProblem(null);
    setCrew((was) => was.filter((c) => c.personId !== mate.personId));
    start(async () => {
      try {
        await takeOffBooking({ bookingId, personId: mate.personId });
      } catch (err) {
        setCrew((was) => [...was, mate]);
        setProblem(err instanceof Error ? err.message : 'Could not do that');
      }
    });
  };

  return (
    <section className="q-card q-stack q-stack-sm q-dashboard-target q-booking-section" id="booking-crew">
      <h2 className="q-reading">{sayCrew(crew)}</h2>

      {crew.length > 0 && (
        <div className="q-sheet">
          {crew.map((mate) => (
            <div className="q-onit" key={mate.personId}>
              <span className="q-stack q-stack-xs">
                {/* The studio's own spelling, of the name and of the position. */}
                <strong className="q-strong">{mate.name}</strong>
                {mate.positions.length > 0
                  ? (
                    <span className="q-row q-row-sm">
                      {mate.positions.map((title) => (
                        <PositionTag key={title} position={title} tint={tintForPosition(tints, title)} />
                      ))}
                    </span>
                  )
                  : <span className="q-meta">No position given</span>}
              </span>
              <button
                type="button" className="q-btn q-btn-ghost q-btn-xs"
                disabled={working} onClick={() => remove(mate)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <BookingCrewPicker team={roster} assigned={crew} disabled={working}
        start={start} onAssign={add} />

      {problem && <p className="q-note q-note-bad">{problem}</p>}
    </section>
  );
}
