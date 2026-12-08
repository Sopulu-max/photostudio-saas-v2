import type { Package } from '@/weave/packages/shape';
import { BOOKING_FORM_ID } from './formShape';
import { MAX_PACKAGE_QUANTITY, type BookingPackage, type PackageQuantity } from './shape';

export type PackageChoice = Pick<Package, 'id' | 'name' | 'price' | 'currency'> & { promise: string };
export type SelectedPackage = Omit<BookingPackage, 'position' | 'packageId'> & { packageId: string };
export type BookingPackageEdit = { revision: string; packages: PackageQuantity[]; removeDetached: number[] };
export const BOOKING_PACKAGE_COLUMNS = 'position, package_id, name, quantity, unit_price_minor, currency';

export type BookingPackageRow = {
  position: number; package_id: string | null; name: string;
  quantity: number; unit_price_minor: number | null; currency: string;
};

export function bookedPackageOf(row: BookingPackageRow): BookingPackage {
  return {
    position: row.position, packageId: row.package_id, name: row.name,
    quantity: row.quantity, unitMinor: row.unit_price_minor, currency: row.currency,
  };
}

export function beginPackageEdit(revision: string, lines: BookingPackage[]): BookingPackageEdit {
  return {
    revision,
    packages: lines.flatMap(({ packageId, quantity }) => packageId ? [{ packageId, quantity }] : []),
    removeDetached: [],
  };
}

export function packageEditChanged(edit: BookingPackageEdit, lines: BookingPackage[]) {
  const saved = lines.filter((line) => line.packageId !== null);
  const quantities = new Map(saved.map(({ packageId, quantity }) => [packageId, quantity]));
  return edit.removeDetached.length > 0 || edit.packages.length !== saved.length
    || edit.packages.some(({ packageId, quantity }) => quantities.get(packageId) !== quantity);
}

export function adjustPackageQuantity(current: PackageQuantity[], packageId: string, delta: -1 | 1): PackageQuantity[] {
  const line = current.find((item) => item.packageId === packageId);
  const quantity = (line?.quantity ?? 0) + delta;
  if (quantity > MAX_PACKAGE_QUANTITY) return current;
  if (quantity <= 0) return current.filter((item) => item.packageId !== packageId);
  if (!line) return [...current, { packageId, quantity }];
  return current.map((item) => item.packageId === packageId ? { ...item, quantity } : item);
}

export function selectedPackageLines(
  selection: PackageQuantity[], catalogue: PackageChoice[], saved: BookingPackage[] = [],
): SelectedPackage[] {
  const available = new Map(catalogue.map((pack) => [pack.id, pack]));
  const booked = new Map(saved.map((line) => [line.packageId, line]));
  return selection.flatMap(({ packageId, quantity }) => {
    const previous = booked.get(packageId);
    if (previous) {
      const { name, unitMinor, currency } = previous;
      return [{ packageId, quantity, name, unitMinor, currency }];
    }
    const pack = available.get(packageId);
    return pack ? [{ packageId, quantity, name: pack.name, unitMinor: pack.price, currency: pack.currency }] : [];
  });
}

export function packageWriteLines(selection: PackageQuantity[]) {
  if (!Array.isArray(selection)) throw new Error('Invalid package selection.');
  const ids = new Set<string>();
  return selection.map((line) => {
    if (!line || !BOOKING_FORM_ID.test(line.packageId) || ids.has(line.packageId)
      || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_PACKAGE_QUANTITY) {
      throw new Error('Invalid package quantities.');
    }
    ids.add(line.packageId);
    return { package_id: line.packageId, quantity: line.quantity };
  });
}

export function packageEditArgs(edit: BookingPackageEdit) {
  if (!Number.isFinite(Date.parse(edit.revision)) || !Array.isArray(edit.removeDetached)
    || edit.removeDetached.some((position) => !Number.isInteger(position) || position < 1 || position > 2_147_483_647)) {
    throw new Error('Invalid package selection.');
  }
  return {
    p_revision: edit.revision, p_packages: packageWriteLines(edit.packages), p_remove_detached: edit.removeDetached,
  };
}
