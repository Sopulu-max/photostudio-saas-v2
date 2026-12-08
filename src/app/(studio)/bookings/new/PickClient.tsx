'use client';

import { Check, Plus, Search, UserRound } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { ClientMatch } from '@/weave/clients/shape';

export function PickClient({ client, disabled, onSelect, initialQuery = '', excludeId, addLabel = 'Add new client' }: {
  client: ClientMatch | null;
  disabled: boolean;
  onSelect: (client: ClientMatch | null) => void;
  initialQuery?: string;
  excludeId?: string | null;
  addLabel?: string;
}) {
  const id = useId();
  const listId = `${id}-matches`;
  const [open, setOpen] = useState(Boolean(initialQuery));
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<{ term: string; matches: ClientMatch[] | null }>();
  const [active, setActive] = useState(-1);
  const term = query.trim();
  const searching = open && !disabled && Boolean(term);
  const matches = searching && result?.term === term
    ? result.matches?.filter((match) => match.id !== excludeId) ?? null
    : undefined;
  const hasMatches = Boolean(matches?.length);

  useEffect(() => {
    if (!searching) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/bookings/new/client-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(term),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Client search failed');
        const matches: ClientMatch[] = await response.json();
        if (!controller.signal.aborted) setResult({ term, matches });
      } catch {
        if (!controller.signal.aborted) setResult({ term, matches: null });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searching, term]);

  function close() {
    setOpen(false);
    setQuery('');
    setActive(-1);
    setResult(undefined);
  }

  function select(match: ClientMatch | null) {
    close();
    onSelect(match);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
    if (event.key === 'Enter') {
      // Enter in the picker should never submit the booking.
      event.preventDefault();
      const match = matches?.[active];
      if (match) select(match);
    }
    if (matches?.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const next = event.key === 'ArrowDown'
        ? Math.min(active + 1, matches.length - 1)
        : active < 0 ? matches.length - 1 : Math.max(active - 1, 0);
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
    }
  }

  return (
    <div className="q-auth-field">
      <div className="q-row q-row-between q-client-picker-label">
        <label className="q-label" htmlFor={id}>Client record</label>
        <button type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={disabled}
          onClick={() => select(null)}>
          <Plus size={14} aria-hidden="true" />
          {addLabel}
        </button>
      </div>
      <div className="q-picker-control">
        {client && !open ? <UserRound size={17} aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}
        <input
          id={id} className="q-input" role="combobox" autoComplete="off"
          aria-autocomplete="list" aria-expanded={hasMatches}
          aria-controls={hasMatches ? listId : undefined}
          aria-activedescendant={hasMatches && active >= 0 ? `${listId}-${active}` : undefined}
          placeholder="Search by name, email, or phone"
          maxLength={200} disabled={disabled}
          value={open ? query : client?.name ?? ''}
          onFocus={() => setOpen(true)}
          onBlur={close}
          onChange={(event) => {
            setOpen(true);
            setQuery(event.target.value);
            setActive(-1);
          }}
          onKeyDown={navigate}
        />
        {client && !open && <Check size={17} className="q-picker-check" aria-hidden="true" />}
      </div>
      {searching && (
        <div className="q-picker-results">
          {matches?.length ? (
            <ul id={listId} role="listbox" aria-label="Matching clients" className="q-picker-list">
              {matches.map((match, index) => {
                const contact = [match.email, match.phone].filter(Boolean).join(' · ');
                return (
                  <li key={match.id} id={`${listId}-${index}`} role="option" aria-selected={index === active}
                    className="q-picker-option" onMouseDown={(event) => event.preventDefault()}
                    onClick={() => select(match)}>
                    <span className="q-client-match-name">{match.name}</span>
                    {match.id === client?.id && <Check size={16} className="q-picker-check" aria-hidden="true" />}
                    {contact && <span className="q-client-match-contact">{contact}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="q-client-search-status" role="status">
              {matches === undefined ? 'Searching clients…' : matches === null ? 'Client search unavailable.' : 'No matching clients.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
