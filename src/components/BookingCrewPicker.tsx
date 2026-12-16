'use client';

import { useId, useRef, useState, type KeyboardEvent, type TransitionStartFunction } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Mate } from '@/weave/crew/actions';
import { addToTeam } from '@/weave/team/actions';
import { PositionTag, positionTintMap, tintForPosition } from './PositionTag';

export function BookingCrewPicker({ team, assigned, disabled, start, onAssign }: {
  team: Mate[];
  assigned: Mate[];
  disabled: boolean;
  start: TransitionStartFunction;
  onAssign: (mate: Mate) => void;
}) {
  const [mode, setMode] = useState<'existing' | 'create' | null>(null);
  const [created, setCreated] = useState<Mate[]>([]);
  const [personId, setPersonId] = useState('');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const ids = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  // A freshly created member is available before the server-rendered roster refreshes.
  const roster = [...team, ...created.filter((mate) => !team.some((person) => person.personId === mate.personId))];
  const available = roster.filter((mate) => !assigned.some((person) => person.personId === mate.personId));
  const member = available.find((mate) => mate.personId === personId);
  const tints = positionTintMap(roster);
  const creating = mode === 'create';
  const canAdd = !disabled && (creating ? Boolean(name.trim()) : Boolean(member));

  function open(next: typeof mode) {
    setMode(next);
    setPersonId('');
    setName('');
    setProblem(null);
    setPickerOpen(false);
  }

  function choose(mate: Mate) {
    setPersonId(mate.personId);
    setPickerOpen(false);
    triggerRef.current?.focus();
  }

  function focusOption(index: number) {
    /* The list renders after the state change that opens it. */
    requestAnimationFrame(() => {
      document.getElementById(`${ids}-option-${index}`)?.focus();
    });
  }

  function triggerKeys(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape' && pickerOpen) {
      event.preventDefault();
      setPickerOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setPickerOpen(true);
      focusOption(0);
    }
  }

  function optionKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown'
        ? Math.min(index + 1, available.length - 1)
        : Math.max(index - 1, 0);
      focusOption(next);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setPickerOpen(false);
      triggerRef.current?.focus();
    }
  }

  function add() {
    if (!canAdd) return;
    if (member && !creating) {
      onAssign(member);
      open(null);
      return;
    }

    const newName = name.trim();
    setProblem(null);
    start(async () => {
      try {
        const { id } = await addToTeam({ name: newName });
        const mate = { personId: id, name: newName, positions: [] };
        setCreated((current) => [...current, mate]);
        onAssign(mate);
        open(null);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not create the team member.');
      }
    });
  }

  function handleEnter(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing
      || !(event.target instanceof HTMLInputElement)) return;
    // The picker can sit inside the new booking form.
    event.preventDefault();
    add();
  }

  if (!mode) {
    return (
      <button type="button" className="q-btn q-btn-secondary q-btn-sm q-start-btn"
        onClick={() => open(available.length ? 'existing' : 'create')} disabled={disabled}>
        Add team member
      </button>
    );
  }

  return (
    <div className="q-stack q-stack-sm" onKeyDown={handleEnter}>
      {creating ? (
        <label className="q-auth-field">
          <span className="q-label">Team member name</span>
          <input className="q-input" value={name} autoFocus disabled={disabled}
            onChange={(event) => setName(event.target.value)} />
        </label>
      ) : (
        <div
          className="q-auth-field q-suggested-anchor"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPickerOpen(false);
          }}
        >
          <span className="q-label" id={`${ids}-label`}>Team member</span>
          <button
            ref={triggerRef} id={`${ids}-trigger`} type="button"
            className="q-picker-control q-crew-picker-trigger"
            aria-haspopup="listbox" aria-expanded={pickerOpen} aria-controls={`${ids}-list`}
            aria-labelledby={`${ids}-label ${ids}-trigger-value`}
            disabled={disabled}
            onClick={() => setPickerOpen((was) => !was)}
            onKeyDown={triggerKeys}
          >
            <span
              id={`${ids}-trigger-value`}
              className={member ? 'q-crew-picker-value' : 'q-crew-picker-value q-crew-picker-value-placeholder'}
            >
              {member ? member.name : 'Select team member'}
            </span>
            {member && member.positions.length > 0 && (
              <span className="q-row q-row-sm">
                {member.positions.map((title) => (
                  <PositionTag key={title} position={title} tint={tintForPosition(tints, title)} />
                ))}
              </span>
            )}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {pickerOpen && (
            <div className="q-picker-results">
              <ul className="q-picker-list" role="listbox" id={`${ids}-list`} aria-label="Team member">
                {available.map((mate, index) => (
                  <li key={mate.personId}>
                    <button
                      type="button" id={`${ids}-option-${index}`} role="option"
                      aria-selected={mate.personId === personId}
                      className="q-picker-option q-crew-picker-option" disabled={disabled}
                      onMouseDown={(event) => { event.preventDefault(); choose(mate); }}
                      onClick={() => choose(mate)}
                      onKeyDown={(event) => optionKeys(event, index)}
                    >
                      <span>{mate.name}</span>
                      {mate.positions.length > 0 && (
                        <span className="q-row q-row-sm">
                          {mate.positions.map((title) => (
                            <PositionTag key={title} position={title} tint={tintForPosition(tints, title)} />
                          ))}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/*
        * Position is read off the person, never typed here: a booking form
        * is not the place to decide what somebody's job is. It rides beside
        * the name as a coloured tag in the picker itself, so the right
        * person for the work is visible before anyone is selected.
        */}
      {creating && (
        <p className="q-meta">Position can be assigned in Team after creation.</p>
      )}

      <div className="q-row q-row-sm">
        <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={add} disabled={!canAdd}>
          {creating ? (disabled ? 'Creating team member' : 'Create and assign') : 'Add to booking'}
        </button>
        {(!creating || available.length > 0) && (
          <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={disabled}
            onClick={() => open(creating ? 'existing' : 'create')}>
            {creating ? 'Choose existing member' : 'Create team member'}
          </button>
        )}
        <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={disabled}
          onClick={() => open(null)}>
          Cancel
        </button>
      </div>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}
