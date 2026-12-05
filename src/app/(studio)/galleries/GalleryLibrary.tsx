'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Images, Plus, Search } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { makeGallery, type allGalleries } from '@/weave/galleries/actions';
import type { GalleryTemplate } from '@/weave/galleries/shape';

export function GalleryLibrary({ galleries, templates, today }: {
  galleries: Awaited<ReturnType<typeof allGalleries>>; templates: GalleryTemplate[]; today: string;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [problem, setProblem] = useState('');
  const [pending, start] = useTransition();
  const filtered = galleries.flatMap((gallery) => {
    const state = !gallery.sharedAt ? 'Draft' : gallery.expiresOn && gallery.expiresOn < today ? 'Expired' : 'Published';
    const matches = [gallery.name, gallery.clientName].some((value) => value?.toLowerCase().includes(query.trim().toLowerCase()));
    return matches && (status === 'all' || state === status) ? [{ ...gallery, state }] : [];
  });

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setProblem('');
    start(async () => {
      try {
        const { id } = await makeGallery({ name: String(fields.get('name')), templateId: String(fields.get('template') ?? '') || null });
        router.push(`/galleries/${id}`);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not create the gallery');
      }
    });
  }

  return (
    <div className="q-page q-page-wide q-studio-gallery">
      <header className="q-page-header q-studio-gallery-heading">
        <h1 className="q-page-title">Galleries</h1>
        {!creating && <button className="q-btn q-btn-primary" type="button" onClick={() => setCreating(true)}>
          <Plus size={17} aria-hidden="true" /> New gallery
        </button>}
      </header>

      {creating && (
        <form className="q-gallery-create q-stack q-stack-sm" onSubmit={create}>
          <h2 className="q-section-title">New gallery</h2>
          <label className="q-auth-field">
            <span className="q-label">Gallery name</span>
            <input className="q-input" name="name" required autoFocus disabled={pending} placeholder="e.g. Studio portfolio" />
          </label>
          {templates.length > 0 && <label className="q-auth-field">
            <span className="q-label">Template</span>
            <select className="q-input" name="template" disabled={pending}>
              <option value="">Blank gallery</option>
              {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
          </label>}
          {problem && <p className="q-gallery-problem" role="alert">{problem}</p>}
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-primary" type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create gallery'}</button>
            <button className="q-btn q-btn-ghost" type="button" disabled={pending} onClick={() => { setCreating(false); setProblem(''); }}>Cancel</button>
          </div>
        </form>
      )}

      {galleries.length > 0 && <div className="q-gallery-library-tools">
        <label className="q-gallery-library-search">
          <Search size={17} aria-hidden="true" />
          <input className="q-input" type="search" aria-label="Search galleries" placeholder="Search galleries" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select className="q-input q-input-sm" aria-label="Gallery status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">All statuses</option>
          <option>Draft</option><option>Published</option><option>Expired</option>
        </select>
      </div>}

      {filtered.length === 0 ? (
        <div className="q-gallery-library-empty"><Images size={30} strokeWidth={1.2} aria-hidden="true" />
          <p>{galleries.length > 0 ? 'No matching galleries' : 'No galleries yet'}</p>
        </div>
      ) : (
        <div className="q-gallery-library-grid">
          {filtered.map((gallery) => (
            <Link className="q-gallery-library-item q-plain-link" key={gallery.id} href={`/galleries/${gallery.id}`}>
              <div className="q-gallery-library-cover">
                {gallery.coverUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={gallery.coverUrl} alt="" loading="lazy" />
                  : <Images size={34} strokeWidth={1.1} aria-hidden="true" />}
              </div>
              <div className="q-gallery-library-caption">
                <div className="q-stack q-stack-xs">
                  <h2>{gallery.name}</h2>
                  <span className="q-meta-sm">{gallery.clientName && `${gallery.clientName} · `}{gallery.howMany} {gallery.howMany === 1 ? 'file' : 'files'}
                    {gallery.orders > 0 && ` · ${gallery.orders} ${gallery.orders === 1 ? 'order' : 'orders'}`}
                  </span>
                </div>
                <span className="q-gallery-status" data-state={gallery.state}>{gallery.state}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
