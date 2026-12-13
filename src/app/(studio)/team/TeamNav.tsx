'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const sections = [
  { href: '/team', label: 'Overview' },
  { href: '/team/people', label: 'People' },
  { href: '/team/departments', label: 'Departments' },
  { href: '/team/positions', label: 'Positions' },
  { href: '/team/attendance', label: 'Attendance' },
];

export function TeamNav() {
  const pathname = usePathname();
  const current = sections.find(({ href }) => href !== '/team' && (pathname === href || pathname.startsWith(`${href}/`)))?.href
    ?? '/team';
  return (
    <nav className="q-team-module-nav" aria-label="People workspace">
      {sections.map(({ href, label }) => <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>)}
    </nav>
  );
}
