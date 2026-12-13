'use client';

import Link from 'next/link';

/**
 * The organisation's name at the top of the sidebar is its menu.
 *
 * Identity and settings, nothing more: switching between organisations is
 * only offered when an account holds more than one and a remembered
 * choice exists — until then a switcher here would be decoration.
 */
export function OrgMenu({ studioName, logoUrl }: {
  studioName: string;
  logoUrl: string | null;
}) {
  return (
    <details className="q-org-menu">
      <summary className="q-side-head q-org-menu-head">
        {logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="q-org-logo" src={logoUrl} alt="" />
        )}
        <span>
          <span className="q-side-name">{studioName}</span>
          <span className="q-eyebrow">Organization</span>
        </span>
      </summary>
      <div className="q-org-menu-panel">
        <Link href="/settings">Organization profile</Link>
        <Link href="/settings/configuration">Organization settings</Link>
        <Link href="/">Home</Link>
      </div>
    </details>
  );
}
