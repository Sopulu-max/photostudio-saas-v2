'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const sections = [
  { href: '/bookings', label: 'Bookings' },
  { href: '/bookings/requests', label: 'Requests' },
  { href: '/bookings/forms', label: 'Booking forms' },
];

export function BookingsNav() {
  const pathname = usePathname();
  const current = sections.find(({ href }) => href !== '/bookings' && (pathname === href || pathname.startsWith(`${href}/`)))?.href
    ?? '/bookings';
  return (
    <nav className="q-bookings-module-nav" aria-label="Bookings workspace">
      {sections.map(({ href, label }) => <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>)}
    </nav>
  );
}
