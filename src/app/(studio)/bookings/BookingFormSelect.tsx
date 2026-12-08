import type { StaffBookingForm } from '@/weave/bookings/formShape';
import type { ChangeEvent } from 'react';

export function BookingFormSelect({ label, forms, value, onChange, disabled }: {
  label: string;
  forms: Pick<StaffBookingForm, 'id' | 'title'>[];
  value: string;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  disabled?: boolean;
}) {
  return (
    <label className="q-auth-field">
      <span className="q-label">{label}</span>
      <select className="q-input" value={value} onChange={onChange} disabled={disabled}>
        {forms.map((form) => <option key={form.id} value={form.id}>{form.title}</option>)}
      </select>
    </label>
  );
}
