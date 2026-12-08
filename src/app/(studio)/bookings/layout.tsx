import type { ReactNode } from 'react';
import { BookingsNav } from './BookingsNav';

export default function BookingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="q-bookings-module">
      <BookingsNav />
      {children}
    </div>
  );
}
