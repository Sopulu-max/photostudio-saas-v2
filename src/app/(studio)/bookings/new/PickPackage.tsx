'use client';

import Link from 'next/link';
import { Minus, Plus, Search } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { MAX_PACKAGE_QUANTITY } from '@/weave/bookings/shape';
import type { Package } from '@/weave/packages/shape';
import type { InvoicePackageLine } from '@/weave/payments/shape';
import { money } from '@/weave/store/shape';

export type PackageChoice = Pick<Package, 'id' | 'name' | 'price' | 'currency'> & { promise: string };
export type SelectedPackage = InvoicePackageLine & { packageId: string; currency: string };

export function PickPackage({ catalogue, selection, onAdjust, disabled }: {
  catalogue: PackageChoice[];
  selection: SelectedPackage[];
  onAdjust: (packageId: string, delta: -1 | 1) => void;
  disabled: boolean;
}) {
  const id = useId();
  const listId = `${id}-packages`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = query.trim().toLowerCase();
  const matches = term ? catalogue.filter((pack) => pack.name.toLowerCase().includes(term)) : catalogue;
  const isOpen = open && !disabled;
  const expanded = isOpen && matches.length > 0;
  const quantities = new Map(selection.map((line) => [line.packageId, line.quantity]));

  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, expanded, listId]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function select(pack: PackageChoice) {
    if ((quantities.get(pack.id) ?? 0) >= MAX_PACKAGE_QUANTITY) return;
    onAdjust(pack.id, 1);
    setQuery('');
    close();
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (matches.length === 0) return;
        event.preventDefault();
        setOpen(true);
        setActive(event.key === 'ArrowDown'
          ? Math.min(active + 1, matches.length - 1)
          : active < 0 ? matches.length - 1 : Math.max(active - 1, 0));
        break;
      case 'Enter': {
        event.preventDefault();
        const match = matches[active] ?? (matches.length === 1 && term ? matches[0] : undefined);
        if (isOpen && match) select(match);
        break;
      }
      case 'Escape':
        if (!isOpen) return;
        event.preventDefault();
        close();
        break;
    }
  }

  if (catalogue.length === 0) {
    return <p className="q-note">No packages. <Link className="q-auth-link" href="/packages">Add a package</Link>.</p>;
  }

  return (
    <>
      <div className="q-auth-field">
        <label htmlFor={id} className="q-label">Find a package</label>
        <div className="q-picker-control">
          <Search size={17} aria-hidden="true" />
          <input
            id={id} className="q-input" role="combobox" autoComplete="off"
            aria-autocomplete="list" aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            aria-activedescendant={expanded && matches[active] ? `${listId}-${active}` : undefined}
            placeholder="Search by package name" value={query} disabled={disabled}
            onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={close} onKeyDown={navigate}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(-1);
              setOpen(true);
            }}
          />
        </div>

        {isOpen && (
          <div className="q-picker-results">
            {expanded ? (
              <ul className="q-picker-list" id={listId} role="listbox" aria-label="Matching packages">
                {matches.map((pack, index) => {
                  const quantity = quantities.get(pack.id) ?? 0;
                  return (
                    <li
                      key={pack.id} id={`${listId}-${index}`} role="option" aria-selected={index === active}
                      aria-disabled={quantity >= MAX_PACKAGE_QUANTITY}
                      className="q-picker-option"
                      onMouseDown={(event) => event.preventDefault()} onClick={() => select(pack)}
                    >
                      <span className="q-booking-package-name">
                        <strong className="q-strong">{pack.name}</strong>
                        <span className="q-meta-sm">{pack.promise}</span>
                      </span>
                      <span className="q-booking-package-price">
                        <span className="q-num">{pack.price === null ? 'No price set' : money(pack.price, pack.currency)}</span>
                        {quantity > 0 && <span className="q-meta-sm">Qty {quantity}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="q-booking-package-no-matches" role="status">No matching packages.</p>}
          </div>
        )}
      </div>

      {selection.length > 0 && (
        <ul className="q-booking-package-lines" aria-label="Selected packages">
          {selection.map((line) => (
            <li className="q-booking-package-line" key={line.packageId}>
              <span className="q-booking-package-name">
                <strong className="q-strong">{line.name}</strong>
                {line.unitMinor !== null && line.quantity > 1 && (
                  <span className="q-meta-sm">{money(line.unitMinor, line.currency)} each</span>
                )}
              </span>
              <div className="q-booking-package-steps">
                <button type="button" className="q-btn q-btn-secondary q-booking-package-step"
                  aria-label={`Remove one ${line.name}`} disabled={disabled}
                  onClick={() => onAdjust(line.packageId, -1)}>
                  <Minus size={15} aria-hidden="true" />
                </button>
                <span className="q-num" aria-live="polite">Qty {line.quantity}</span>
                <button type="button" className="q-btn q-btn-secondary q-booking-package-step"
                  aria-label={`Add one ${line.name}`} disabled={disabled || line.quantity >= MAX_PACKAGE_QUANTITY}
                  onClick={() => onAdjust(line.packageId, 1)}>
                  <Plus size={15} aria-hidden="true" />
                </button>
              </div>
              <span className="q-num q-booking-package-total">
                {line.unitMinor === null ? 'No price set' : money(line.unitMinor * line.quantity, line.currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
