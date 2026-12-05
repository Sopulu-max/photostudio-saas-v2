import { Minus, Plus } from 'lucide-react';
import type { PackageElement } from '@/weave/packages/elements';
import { elementUpdate, type ElementDraft } from './PackageElementControls';

export function InclusionQuantity({ element, label, draft, working, onDraft, onQuantity }: {
  element: PackageElement;
  label: string;
  draft?: ElementDraft;
  working: boolean;
  onDraft: (quantity: string) => void;
  onQuantity: (quantity: string) => void;
}) {
  const count = elementUpdate(element, draft).count ?? element.count ?? 1;
  return (
    <div className="q-package-inclusion-actions" onBlur={(event) => {
      if (draft?.quantity !== undefined && !event.currentTarget.contains(event.relatedTarget)) onQuantity(draft.quantity);
    }}>
      <div className="q-package-stepper">
        <button type="button" className="q-package-stepper-button" disabled={working || count <= 1}
          aria-label={`Decrease quantity for ${label}`} onClick={() => onQuantity(String(count - 1))}>
          <Minus size={14} aria-hidden="true" />
        </button>
        <input className="q-package-stepper-input" type="number" min="1" max="100000" required disabled={working}
          aria-label={`Quantity for ${label}`} value={draft?.quantity ?? element.count ?? ''}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onQuantity(event.currentTarget.value);
            }
          }} />
        <button type="button" className="q-package-stepper-button" disabled={working || count >= 100_000}
          aria-label={`Increase quantity for ${label}`} onClick={() => onQuantity(String(count + 1))}>
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function InclusionTerm({ value, changed, working, onDraft, onSave }: {
  value: string;
  changed: boolean;
  working: boolean;
  onDraft: (text: string) => void;
  onSave: () => void;
}) {
  return (
    <details className="q-package-term">
      <summary aria-disabled={working || undefined} onClick={(event) => { if (working) event.preventDefault(); }}>Edit term</summary>
      <form className="q-row q-row-sm" onSubmit={(event) => { event.preventDefault(); onSave(); }}>
        <input className="q-input q-input-sm" type="text" aria-label="Session term" disabled={working}
          value={value} onChange={(event) => onDraft(event.target.value)} />
        <button type="submit" className="q-btn q-btn-secondary q-btn-xs" disabled={working || !changed}>Save term</button>
      </form>
    </details>
  );
}
