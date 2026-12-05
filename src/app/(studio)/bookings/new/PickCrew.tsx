'use client';

import type { TransitionStartFunction } from 'react';
import { BookingCrewPicker } from '@/components/BookingCrewPicker';
import type { Mate } from '@/weave/crew/actions';

/** Crew selected for the booking draft. */
export function PickCrew({ team, roles, staffing, onChange, disabled, start }: {
  team: Mate[];
  roles: string[];
  staffing: Mate[];
  onChange: (staffing: Mate[]) => void;
  disabled: boolean;
  start: TransitionStartFunction;
}) {
  return (
    <div className="q-stack q-stack-sm">
      {staffing.length > 0 && (
        <div className="q-sheet">
          {staffing.map((mate) => (
            <div className="q-onit" key={mate.personId}>
              <span className="q-stack q-stack-xs">
                <strong className="q-strong">{mate.name}</strong>
                <span className="q-meta">{mate.role ?? 'No role given'}</span>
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

      <BookingCrewPicker team={team} assigned={staffing} roles={roles} disabled={disabled}
        start={start} onAssign={(mate) => onChange([...staffing, mate])} />
    </div>
  );
}
