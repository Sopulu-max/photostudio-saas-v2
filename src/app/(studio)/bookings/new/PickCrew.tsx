'use client';

import type { TransitionStartFunction } from 'react';
import { BookingCrewPicker } from '@/components/BookingCrewPicker';
import { PositionTag, positionTintMap, tintForPosition } from '@/components/PositionTag';
import type { Mate } from '@/weave/crew/actions';

/** Crew selected for the booking draft. */
export function PickCrew({ team, staffing, onChange, disabled, start }: {
  team: Mate[];
  staffing: Mate[];
  onChange: (staffing: Mate[]) => void;
  disabled: boolean;
  start: TransitionStartFunction;
}) {
  const tints = positionTintMap([...team, ...staffing]);
  return (
    <div className="q-stack q-stack-sm">
      {staffing.length > 0 && (
        <div className="q-sheet">
          {staffing.map((mate) => (
            <div className="q-onit" key={mate.personId}>
              <span className="q-stack q-stack-xs">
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
                type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={disabled}
                onClick={() => onChange(staffing.filter((person) => person.personId !== mate.personId))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      <BookingCrewPicker team={team} assigned={staffing} disabled={disabled}
        start={start} onAssign={(mate) => onChange([...staffing, mate])} />
    </div>
  );
}
