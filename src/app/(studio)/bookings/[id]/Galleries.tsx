'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { makeGallery } from '@/weave/galleries/actions';
import { sayGallery, type GalleryActivity, type GallerySummary, type GalleryTemplate } from '@/weave/galleries/shape';
import { sayPromise, standingOfPromise } from '@/weave/packages/shape';
import type { PriceList } from '@/weave/store/shape';
import { GalleryControls, type Run } from '../../galleries/GalleryControls';

/** Galleries are explicit delivery promises, not a derived view of selects. */
export function Galleries({
  bookingId, galleries, activity, templates, origin, lists,
}: {
  bookingId: string;
  galleries: GallerySummary[];
  activity: GalleryActivity[];
  templates: GalleryTemplate[];
  origin: string;
  lists: PriceList[];
}) {
  const [name, setName] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [working, start] = useTransition();

  const run: Run = (fn) => {
    setProblem(null);
    start(async () => {
      try { await fn(); } catch (error) {
        setProblem(error instanceof Error ? error.message : 'That did not work');
      }
    });
  };

  const make = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setProblem('A gallery needs a name.'); return; }
    run(async () => {
      await makeGallery({ bookingId, name, templateId: templateId || null });
      setName('');
    });
  };

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(`${origin}/g/${token}`);
      setCopied(token);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setProblem('Could not copy the link; it is shown above.');
    }
  };

  return (
    <section className="q-card q-stack q-stack-sm q-booking-section">
      <h2 className="q-section-title">Galleries</h2>
      {galleries.length === 0 ? (
        <p className="q-empty">No gallery made from this booking yet.</p>
      ) : (
        <div className="q-stack q-stack-sm">
          {galleries.map((gallery) => (
            <div key={gallery.id} id={`gallery-${gallery.id}`} className="q-tile q-stack q-stack-xs q-dashboard-target">
              <div className="q-row q-row-between">
                <Link className="q-strong" href={`/galleries/${gallery.id}`}>{gallery.name}</Link>
                <span className={gallery.sharedAt ? 'q-meta' : 'q-meta q-warm'}>{sayGallery(gallery)}</span>
                {gallery.picturesPromised !== null && (
                  <span className={
                    standingOfPromise(gallery.howMany, gallery.picturesPromised).kind === 'over'
                      ? 'q-promise q-gallery-delivery-progress q-promise-over' : 'q-promise q-gallery-delivery-progress'
                  }>
                    {gallery.picturesPromised > 0 && (
                      <progress aria-hidden="true" className="q-gallery-delivery-meter"
                        max={gallery.picturesPromised} value={Math.min(gallery.howMany, gallery.picturesPromised)} />
                    )}
                    <span>{sayPromise(gallery.howMany, gallery.picturesPromised)}</span>
                  </span>
                )}
              </div>
              {gallery.sharedAt && <span className="q-meta-sm">{origin}/g/{gallery.token}</span>}
              <GalleryControls gallery={gallery} activity={activity.find((entry) => entry.galleryId === gallery.id)} bookingId={bookingId} origin={origin} lists={lists}
                copied={copied} copy={copy} working={working} run={run} />
            </div>
          ))}
        </div>
      )}
      <form className="q-row q-row-sm" onSubmit={make}>
        <input className="q-input" placeholder="Name a new gallery" value={name}
          onChange={(event) => setName(event.target.value)} disabled={working} />
        {templates.length > 0 && (
          <select className="q-input q-input-sm" value={templateId} disabled={working}
            onChange={(event) => setTemplateId(event.target.value)}>
            <option value="">Start with one section</option>
            {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
          </select>
        )}
        <button className="q-btn q-btn-secondary" type="submit" disabled={working}>
          {working ? 'Making' : 'Make one'}
        </button>
      </form>
      {problem && <p className="q-meta">{problem}</p>}
    </section>
  );
}
