'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  removeOrganizationLogo, updateBranding, uploadOrganizationLogo,
} from '@/weave/settings/actions';
import { SOCIAL_PLATFORMS, type Organization } from '@/weave/settings/shape';

function LogoBlock({ kind, label, url }: {
  kind: 'primary' | 'secondary';
  label: string;
  url: string | null;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  function run(fn: () => Promise<unknown>) {
    setProblem(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  return (
    <div className="q-stack q-stack-xs">
      <h3 className="q-reading">{label}</h3>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="q-org-logo-lg" src={url} alt="" />
      ) : (
        <p className="q-meta">No {label.toLowerCase()} set</p>
      )}
      <form
        className="q-row q-row-sm"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          form.set('kind', kind);
          run(() => uploadOrganizationLogo(form));
        }}
      >
        <input className="q-input" type="file" name="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={working} aria-label={`${label} file`} />
        <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
          {working ? 'Uploading' : 'Upload'}
        </button>
        {url && (
          <button
            type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working}
            onClick={() => run(() => removeOrganizationLogo(kind))}
          >
            Remove
          </button>
        )}
      </form>
      {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
    </div>
  );
}

export function BrandingForm({ organization, logoUrls, canManage }: {
  organization: Organization;
  logoUrls: { primary: string | null; secondary: string | null };
  canManage: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [working, start] = useTransition();
  const [primaryColor, setPrimaryColor] = useState(organization.brandPrimaryColor ?? '#2e5b4c');
  const [secondaryColor, setSecondaryColor] = useState(organization.brandSecondaryColor ?? '#faf8f4');

  function run(fn: () => Promise<unknown>) {
    setProblem(null);
    setSaid(null);
    start(async () => {
      try {
        await fn();
        setSaid('Saved');
        router.refresh();
      } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  }

  if (!canManage) {
    return (
      <section className="q-card q-profile-card" aria-label="Branding">
        <dl className="q-profile-contact">
          <div>
            <dt>Primary colour</dt>
            <dd>{organization.brandPrimaryColor ?? <span className="q-profile-absent">Not set</span>}</dd>
          </div>
          <div>
            <dt>Secondary colour</dt>
            <dd>{organization.brandSecondaryColor ?? <span className="q-profile-absent">Not set</span>}</dd>
          </div>
          <div>
            <dt>Brand description</dt>
            <dd>{organization.brandDescription ?? <span className="q-profile-absent">Not set</span>}</dd>
          </div>
        </dl>
        <p className="q-meta">Only an owner or administrator can change branding.</p>
      </section>
    );
  }

  return (
    <div className="q-stack q-stack-md">
      <section className="q-card q-stack q-stack-sm" aria-labelledby="brand-logos-heading">
        <h2 id="brand-logos-heading" className="q-reading">Logos</h2>
        <div className="q-people-form-grid">
          <LogoBlock kind="primary" label="Primary logo" url={logoUrls.primary} />
          <LogoBlock kind="secondary" label="Secondary logo" url={logoUrls.secondary} />
        </div>
        <p className="q-meta">Logos appear on public surfaces — booking forms, invoices, galleries and the print store. The application itself keeps the Weave design system.</p>
      </section>

      <form
        className="q-stack q-stack-md"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const socialLinks: Record<string, string> = {};
          for (const platform of SOCIAL_PLATFORMS) {
            socialLinks[platform] = String(form.get(`social-${platform}`) ?? '');
          }
          run(() => updateBranding({
            brandPrimaryColor: primaryColor,
            brandSecondaryColor: secondaryColor,
            brandDescription: String(form.get('brandDescription') ?? ''),
            socialLinks,
          }));
        }}
      >
        <section className="q-card q-stack q-stack-sm" aria-labelledby="brand-colours-heading">
          <h2 id="brand-colours-heading" className="q-reading">Brand colours</h2>
          <div className="q-people-form-grid">
            <div className="q-field">
              <label className="q-label" htmlFor="brand-primary">Primary colour</label>
              <span className="q-row q-row-sm">
                <input
                  className="q-input" id="brand-primary" type="color" disabled={working}
                  value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)}
                />
                <span className="q-meta">{primaryColor}</span>
              </span>
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="brand-secondary">Secondary colour</label>
              <span className="q-row q-row-sm">
                <input
                  className="q-input" id="brand-secondary" type="color" disabled={working}
                  value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)}
                />
                <span className="q-meta">{secondaryColor}</span>
              </span>
            </div>
            <div className="q-field q-people-form-wide">
              <label className="q-label" htmlFor="brand-desc">Brand description</label>
              <textarea
                className="q-input" id="brand-desc" name="brandDescription" rows={3} disabled={working}
                defaultValue={organization.brandDescription ?? ''}
              />
            </div>
          </div>
        </section>

        <section className="q-card q-stack q-stack-sm" aria-labelledby="brand-social-heading">
          <h2 id="brand-social-heading" className="q-reading">Social media</h2>
          <div className="q-people-form-grid">
            {SOCIAL_PLATFORMS.map((platform) => (
              <div key={platform} className="q-field">
                <label className="q-label" htmlFor={`social-${platform}`}>{platform}</label>
                <input
                  className="q-input" id={`social-${platform}`} name={`social-${platform}`} disabled={working}
                  defaultValue={organization.socialLinks[platform] ?? ''}
                  placeholder="https://"
                />
              </div>
            ))}
          </div>
        </section>

        {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
        <div className="q-row q-row-between">
          <span className="q-meta">{said ?? (working ? 'Saving' : '')}</span>
          <button className="q-btn q-btn-primary" type="submit" disabled={working}>
            {working ? 'Saving' : 'Save branding'}
          </button>
        </div>
      </form>
    </div>
  );
}
