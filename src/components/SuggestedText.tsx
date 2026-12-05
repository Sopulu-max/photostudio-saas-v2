'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';

export function SuggestedText({
  label, suggestions, placeholder, name, defaultValue = '', value, onChange, disabled, hint,
}: {
  label: string;
  suggestions: string[];
  placeholder: string;
  name?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const id = useId();
  const listId = `${id}-suggestions`;
  const [draft, setDraft] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState(false);
  const [active, setActive] = useState(-1);
  const text = value ?? draft;
  const term = filter ? text.trim().toLowerCase() : '';
  const options = suggestions.filter((option) => option.toLowerCase().includes(term)).slice(0, 8);
  const expanded = open && !disabled && options.length > 0;

  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, expanded, listId]);

  function close() {
    setOpen(false);
    setFilter(false);
    setActive(-1);
  }

  function change(next: string) {
    if (value === undefined) setDraft(next);
    onChange?.(next);
  }

  function select(option: string) {
    change(option);
    close();
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (options.length === 0) return;
        event.preventDefault();
        setOpen(true);
        setActive(event.key === 'ArrowDown'
          ? Math.min(active + 1, options.length - 1)
          : active < 0 ? options.length - 1 : Math.max(active - 1, 0));
        break;
      }
      case 'Enter':
        if (!expanded) return;
        event.preventDefault();
        if (options[active]) select(options[active]);
        else close();
        break;
      case 'Escape':
        if (!open) return;
        event.preventDefault();
        close();
        break;
    }
  }

  return (
    <div className="q-auth-field q-suggested-field">
      <label className="q-label" htmlFor={id}>{label}</label>
      <div className="q-suggested-anchor">
        <div className="q-picker-control q-suggested-control">
          <input
            id={id} name={name} className="q-input" role="combobox" autoComplete="off"
            aria-autocomplete="list" aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            aria-activedescendant={expanded && options[active] ? `${listId}-${active}` : undefined}
            aria-describedby={hint ? `${id}-hint` : undefined}
            value={text} placeholder={placeholder} disabled={disabled}
            onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={close} onKeyDown={navigate}
            onChange={(event) => {
              change(event.target.value);
              setFilter(true);
              setOpen(true);
              setActive(-1);
            }}
          />
          <ChevronDown size={16} aria-hidden="true" />
        </div>
        {expanded && (
          <div className="q-picker-results">
            <ul className="q-picker-list" id={listId} role="listbox" aria-label={`${label} suggestions`}>
              {options.map((option, index) => (
                <li
                  key={option} id={`${listId}-${index}`} role="option" aria-selected={index === active}
                  className="q-picker-option" onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(option)}
                >
                  <span>{option}</span>
                  {option === text && <Check size={16} className="q-picker-check" aria-hidden="true" />}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {hint && <span className="q-auth-hint" id={`${id}-hint`}>{hint}</span>}
    </div>
  );
}
