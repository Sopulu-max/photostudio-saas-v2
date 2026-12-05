'use client';

import { useState, type ReactNode } from 'react';
import type { ElementType, PackageElement } from '@/weave/packages/elements';
import type { Deliverable, DeliverableSample, PhysicalSize } from '@/weave/deliverables/shape';
import type { FilmFormat } from '@/weave/deliverables/highlightFilm';
import type { PackageMedia as Media } from '@/weave/packages/media';
import { money } from '@/weave/store/shape';
import { PackageInclusions, type InclusionEditor } from './PackageInclusion';

export type PackageElementDrop = {
  type: ElementType;
  deliverableId: string | null;
  film?: FilmFormat;
  size?: PhysicalSize;
};

type PresentationEditor = {
  title?: ReactNode;
  description?: ReactNode;
  cover?: (element?: PackageElement) => ReactNode;
  removeSample?: (element: PackageElement, kind: Media['kind']) => ReactNode;
  text?: (element: PackageElement) => ReactNode;
  textKey?: (element: PackageElement) => string;
};

/** The customer offer and its compact studio summary, composed from package contents. */
export function PackageOffer({
  name, about, price, currency, elements, media, catalogue, productSamples = {},
  audience = 'studio', requestHref, onDrop, inclusionEditor, presentationEditor, priceEditor,
}: {
  name: string;
  about: string;
  price: string;
  currency: string;
  elements: PackageElement[];
  media: Media[];
  catalogue: Deliverable[];
  productSamples?: Record<string, DeliverableSample[]>;
  audience?: 'studio' | 'client';
  requestHref?: string;
  onDrop?: (item: PackageElementDrop) => void;
  inclusionEditor?: InclusionEditor;
  presentationEditor?: PresentationEditor;
  priceEditor?: ReactNode;
}) {
  const [over, setOver] = useState(false);

  const words = elements.filter((e) => e.type === 'text' && (presentationEditor?.text || e.body?.trim()));
  const asks = elements.filter((e) => e.type === 'ask' && e.body?.trim());
  const shots = elements
    .filter((e) => (e.type === 'picture' || e.type === 'video') && e.mediaId)
    .map((e) => ({ e, m: media.find((x) => x.id === e.mediaId) }))
    .filter((x): x is { e: PackageElement; m: Media } => Boolean(x.m));

  const amount = price === '' || !Number.isFinite(Number(price))
    ? null
    : Math.round(Number(price) * 100);

  const [lead, ...rest] = shots;
  const client = audience === 'client';
  const bare = shots.length === 0 && words.length === 0 && (client || asks.length === 0);

  const cover = lead && (
    <span className="q-o-lead">
      {lead.m.kind === 'video'
        ? <video src={lead.m.url} muted={!client} loop={!client} playsInline controls={client} preload="metadata" aria-label={client ? name : undefined} />
        /* eslint-disable-next-line @next/next/no-img-element */
        : <img src={lead.m.url} alt="" />}
    </span>
  );

  const particulars = (
    <>
      {presentationEditor?.title ?? (client ? (
        <h1 className="q-o-name">{name || 'Untitled package'}</h1>
      ) : (
        <h2 className="q-o-name">{name || 'Untitled package'}</h2>
      ))}
      {presentationEditor?.description ?? (about && <p className="q-o-desc">{about}</p>)}
      {priceEditor ?? (amount !== null && <p className="q-o-price">{money(amount, currency)}</p>)}
    </>
  );

  const supportingMedia = rest.length > 0 && (
    <div className="q-o-more-shots">
      {rest.map(({ e, m }) => (
        <span key={e.id} className="q-o-shot">
          {m.kind === 'video'
            ? <video src={m.url} muted={!client} loop={!client} playsInline controls={client} preload={client ? 'metadata' : undefined} />
            /* eslint-disable-next-line @next/next/no-img-element */
            : <img src={m.url} alt="" loading={client ? 'lazy' : undefined} />}
          {presentationEditor?.removeSample?.(e, m.kind)}
        </span>
      ))}
    </div>
  );

  /*
   * THE PACKAGE IS THE DROP TARGET, whole. Not a slot between two lines: the
   * offer renders by KIND — the words, then what is promised, then the
   * pictures, then the questions — so where in it something lands is not a
   * thing a studio can choose. Pretending otherwise with an insertion caret
   * would promise a freedom the page does not have.
   */
  return (
    <article
      className={client ? 'q-o q-o-client' : 'q-o'} data-drag-over={over || undefined}
      onDragOver={(event) => {
        if (!onDrop) return;
        if (!event.dataTransfer.types.includes('application/x-weave-element')) return;
        /* Without this the browser refuses the drop and nothing happens. */
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        if (!over) setOver(true);
      }}
      onDragLeave={(event) => {
        /* Moving between children fires leave on the parent; ignore those. */
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setOver(false);
      }}
      onDrop={(event) => {
        if (!onDrop) return;
        const raw = event.dataTransfer.getData('application/x-weave-element');
        setOver(false);
        if (!raw) return;
        event.preventDefault();
        try {
          onDrop(JSON.parse(raw) as PackageElementDrop);
        } catch {
          /* Something else was dragged onto the page. Nothing to add. */
        }
      }}
    >
      {client ? (
        <header className="q-o-client-hero" data-cover={lead?.m.kind}>
          {cover}
          {presentationEditor?.cover?.(lead?.e)}
          <div className="q-o-client-intro">
            {particulars}
            {requestHref && <a className="q-btn q-o-client-request-link" href={requestHref}>Request this package</a>}
          </div>
        </header>
      ) : cover}

      <div className="q-o-body">
        {client ? supportingMedia : particulars}

        {words.map((e) => (
          presentationEditor?.text
            ? <div key={presentationEditor.textKey?.(e) ?? e.id} className="q-package-inline-block">{presentationEditor.text(e)}</div>
            : <p key={e.id} className="q-o-txt">{e.body}</p>
        ))}

        <PackageInclusions elements={elements} catalogue={catalogue} productSamples={productSamples}
          page={client} editor={inclusionEditor}
          empty={bare && <p className="q-o-note">Nothing in this package yet.</p>} />

        {!client && supportingMedia}

        {/* What this package asks a client when they request it. */}
        {audience === 'studio' && asks.length > 0 && (
          <div className="q-o-asks">
            {asks.map((e) => (
              <p key={e.id} className="q-o-ask">{e.body}</p>
            ))}
          </div>
        )}

      </div>
    </article>
  );
}
