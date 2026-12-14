'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/settings/configuration', label: 'General' },
  { href: '/settings/configuration/domains', label: 'Service Domains' },
  { href: '/settings/configuration/categories', label: 'Service Categories' },
  { href: '/settings/configuration/capabilities', label: 'Capabilities' },
];

export function ConfigurationNav() {
  const pathname = usePathname();
  const current = [...items].reverse().find(
    ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
  )?.href ?? '/settings/configuration';

  return (
    <nav className="q-settings-module-nav" aria-label="Business configuration">
      {items.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
