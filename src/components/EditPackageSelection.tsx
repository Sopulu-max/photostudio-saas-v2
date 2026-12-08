'use client';

import { PickPackage } from './PickPackage';
import {
  adjustPackageQuantity, selectedPackageLines, type BookingPackageEdit, type PackageChoice,
} from '@/weave/bookings/packageSelection';
import type { BookingPackage } from '@/weave/bookings/shape';
import { money } from '@/weave/store/shape';

export function EditPackageSelection({ catalogue, lines, edit, onChange, disabled }: {
  catalogue: PackageChoice[];
  lines: BookingPackage[];
  edit: BookingPackageEdit;
  onChange: (edit: BookingPackageEdit) => void;
  disabled: boolean;
}) {
  const detached = lines.filter((line) => line.packageId === null);
  return (
    <>
      <PickPackage catalogue={catalogue} selection={selectedPackageLines(edit.packages, catalogue, lines)}
        disabled={disabled} showCatalogueLink
        onAdjust={(id, delta) => onChange({ ...edit, packages: adjustPackageQuantity(edit.packages, id, delta) })} />
      {!!detached.length && (
        <ul className="q-booking-package-lines" aria-label="Packages removed from the catalogue">
          {detached.map(({ position, name, quantity, unitMinor, currency }) => {
            const removing = edit.removeDetached.includes(position);
            return (
              <li key={position} className="q-booking-package-line">
                <span className="q-booking-package-name">
                  <strong className="q-strong">{name}</strong>
                  <span className="q-meta-sm">Qty {quantity} · {removing ? 'Removal pending' : 'Removed from catalogue'}</span>
                </span>
                <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={disabled}
                  aria-label={removing ? `Keep ${name}` : `Remove ${name} from booking`}
                  onClick={() => onChange({
                    ...edit,
                    removeDetached: removing ? edit.removeDetached.filter((value) => value !== position) : [...edit.removeDetached, position],
                  })}>
                  {removing ? 'Keep' : 'Remove'}
                </button>
                <span className="q-num q-booking-package-total">
                  {unitMinor === null ? 'No price set' : money(unitMinor * quantity, currency)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
