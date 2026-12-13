'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const groups = [
  {
    label: 'Organization',
    items: [
      { href: '/settings', label: 'Profile' },
      { href: '/settings/locations', label: 'Locations' },
      { href: '/settings/branding', label: 'Branding' },
      { href: '/settings/configuration', label: 'Business Configuration' },
    ],
  },
  {
    label: 'Access Management',
    items: [
      { href: '/settings/members', label: 'Members' },
      { href: '/settings/roles', label: 'Roles & Permissions' },
    ],
  },
];

export function SettingsNav() {
  const pathname = usePathname();
  const all = groups.flatMap((g) => g.items);
  const current = all.find(({ href }) => href !== '/settings' && (pathname === href || pathname.startsWith(`${href}/`)))?.href
    ?? '/settings';
  return (
    <nav className="q-settings-module-nav" aria-label="Organization settings">
      {groups.map((group) => (
        <span className="q-settings-nav-group" key={group.label}>
          <span className="q-settings-nav-group-label">{group.label}</span>
          {group.items.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</Link>
          ))}
        </span>
      ))}
    </nav>
  );
}
