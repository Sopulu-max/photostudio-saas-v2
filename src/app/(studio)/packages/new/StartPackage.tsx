'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { PackageOffer } from '@/components/PackageOffer';
import { addPackage } from '@/weave/packages/actions';

export function StartPackage({ studioName }: { studioName: string }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [creating, start] = useTransition();
  const router = useRouter();

  return (
    <div className="q-page q-page-wide q-package-workspace">
      <form className="q-package-builder q-package-start" onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || creating) return;
          setError('');
          start(async () => {
            try {
              const pack = await addPackage({ name });
              router.replace(`/packages/${pack.id}/edit`);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not create the package');
            }
          });
      }}>
        <header className="q-package-work-header">
          <div>
            <Link className="q-package-back-link" href="/packages"><ArrowLeft size={15} aria-hidden="true" /> Packages</Link>
            <h1 className="q-package-work-title">New package</h1>
          </div>
          <button className="q-btn q-btn-primary q-btn-sm q-package-next" type="submit" disabled={creating || !name.trim()}>
            {creating ? 'Creating…' : 'Create draft'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </header>
        {error && <p className="q-note q-note-bad" role="alert">{error}</p>}

        <div className="q-package-work-surface">
          <aside className="q-package-builder-rail q-package-start-rail">
            <label className="q-label" htmlFor="new-package-name">Package name</label>
          </aside>
          <div className="q-package-work-canvas">
            <div className="q-public-package q-package-start-preview" data-surface="client">
              <div className="q-public-package-bar"><span className="q-public-package-studio">{studioName}</span></div>
              <PackageOffer audience="client" name={name} about="" price="" currency="NGN" elements={[]} media={[]} catalogue={[]}
                presentationEditor={{ title: <input id="new-package-name" className="q-o-name q-package-inline-field"
                  required autoFocus value={name} onChange={(event) => setName(event.target.value)}
                  placeholder="Package name" disabled={creating} /> }} />
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
