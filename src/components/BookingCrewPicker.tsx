'use client';

import { useState, type KeyboardEvent, type TransitionStartFunction } from 'react';
import type { Mate } from '@/weave/crew/actions';
import { addToTeam } from '@/weave/team/actions';
import { SuggestedText } from './SuggestedText';

export function BookingCrewPicker({ team, assigned, roles, disabled, start, onAssign }: {
  team: Mate[];
  assigned: Mate[];
  roles: string[];
  disabled: boolean;
  start: TransitionStartFunction;
  onAssign: (mate: Mate) => void;
}) {
  const [mode, setMode] = useState<'existing' | 'create' | null>(null);
  const [created, setCreated] = useState<Mate[]>([]);
  const [personId, setPersonId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // A freshly created member is available before the server-rendered roster refreshes.
  const roster = [...team, ...created.filter((mate) => !team.some((person) => person.personId === mate.personId))];
  const available = roster.filter((mate) => !assigned.some((person) => person.personId === mate.personId));
  const member = available.find((mate) => mate.personId === personId);
  const creating = mode === 'create';
  const knownRole = creating ? null : member?.role;
  const canAdd = !disabled && (creating ? Boolean(name.trim()) : Boolean(member));

  function open(next: typeof mode) {
    setMode(next);
    setPersonId('');
    setName('');
    setRole('');
    setProblem(null);
  }

  function add() {
    if (!canAdd) return;
    const selectedRole = (knownRole ?? role).trim() || null;
    if (member && !creating) {
      onAssign({ ...member, role: selectedRole });
      open(null);
      return;
    }

    const newName = name.trim();
    setProblem(null);
    start(async () => {
      try {
        const { id } = await addToTeam({ name: newName, role: selectedRole });
        const mate = { personId: id, name: newName, role: selectedRole };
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
        <label className="q-auth-field">
          <span className="q-label">Team member</span>
          <select className="q-input" value={personId} disabled={disabled}
            onChange={(event) => setPersonId(event.target.value)}>
            <option value="">Select team member</option>
            {available.map((mate) => (
              <option key={mate.personId} value={mate.personId}>{mate.name}</option>
            ))}
          </select>
        </label>
      )}

      <SuggestedText
        label="Role" placeholder="Search or enter a role" suggestions={roles}
        value={knownRole ?? role} disabled={disabled || Boolean(knownRole)} onChange={setRole}
        hint={knownRole ? 'Role changes are made in Team.' : 'Saved to the team profile.'}
      />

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
