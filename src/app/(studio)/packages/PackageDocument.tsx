'use client';

import { useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addElement } from '@/weave/packages/elementActions';
import { placeToPutPackageMedia, recordPackageMedia } from '@/weave/packages/media';
import type { ElementType } from '@/weave/packages/elements';
import { hangs, saySize, type Deliverable } from '@/weave/deliverables/shape';

/**
 * What can go into a package.
 *
 * Only the palette. There was a list of element rows under this, where the
 * adding, reordering and removing happened — a second copy of the package
 * written out as labels, which a studio had to read alongside the package
 * itself and keep straight. The package edits itself now, so this side has
 * one booking: hand over the things that can go on it.
 *
 * The deliverables ARE the studio's catalogue. A package points at one and
 * says how many, so nobody spells "8x10 framed" twice and the engine knows
 * whether it is posted or handed over. They are drawn HERE exactly as they
 * are drawn on the Deliverables page — the same shelf, the same objects at
 * the same size. They were chips with a 20px mark on them, at which size a
 * framed print and a file are the same grey smudge; the drawing is the whole
 * point of drawing them, and shrinking it threw the point away.
 *
 * EVERYTHING HERE IS DRAGGABLE, and was already drawn as though it were:
 * `q-pal-one` has carried `cursor: grab` since it was written, so the palette
 * has been promising a gesture it did not answer. Dropping onto the package
 * adds; a plain click still adds too, because a tool that can only be dragged
 * cannot be used by somebody who does not drag.
 */

/**
 * THE TWO THINGS A GALLERY IS MADE OF, and they need no catalogue.
 *
 * A studio used to have to invent a deliverable called "Edited image
 * softcopy" on another page before it could promise forty photographs — it
 * was being asked to define the universal. Images and films are what a
 * gallery holds, the way a page holds paragraphs, so they are here from the
 * first minute and the catalogue is for what a studio actually decided on.
 */
const SLOTS: { type: ElementType; label: string }[] = [
  { type: 'picture', label: 'Images' },
  { type: 'video', label: 'Film' },
];

/** Said on the package itself, to sell it. Nothing here is received. */
const TELLING: { type: ElementType; label: string }[] = [
  { type: 'text', label: 'Text' },
  { type: 'ask', label: 'Question' },
];

/** The deliverable drawn as the object it is, the same as on the shelf. */
function Obj({ d }: { d: Deliverable }) {
  if (d.kind === 'digital') return <span className="q-del-file" aria-hidden="true" />;
  return (
    <span
      className={`q-del-obj q-del-as-${d.shownAs ?? 'print'}`}
      aria-hidden="true"
      style={hangs(d)
        ? { ['--q-del-ratio' as string]: `${d.widthMm} / ${d.heightMm}` }
        : undefined}
    />
  );
}

export function PackageDocument({
  packageId, catalogue, working, onAddDeliverable, onAddElement,
}: {
  packageId: string;
  catalogue: Deliverable[];
  working: boolean;
  /*
   * Handed up rather than written here. The designer holds the elements, so
   * it can show the addition at once instead of both halves waiting on the
   * server and the click looking ignored.
   */
  onAddDeliverable: (d: Deliverable) => void;
  onAddElement: (type: ElementType) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const picker = useRef<HTMLInputElement | null>(null);

  /**
   * A picture, in one gesture: upload it, then place it.
   *
   * There was a separate media shelf for this once, which uploaded files into
   * a holding area that had nothing to do with the package — so a studio
   * added a photograph and watched nothing appear. The upload IS the placing.
   */
  async function takePicture(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;

    setProblem(null);
    setAdding(true);
    try {
      const supabase = createClient();
      const { path, token } = await placeToPutPackageMedia({ packageId, name: file.name });
      const { error } = await supabase.storage
        .from('weave-files').uploadToSignedUrl(path, token, file);
      if (error) throw new Error('That file did not upload');

      const { mediaId } = await recordPackageMedia({
        packageId,
        storagePath: path,
        mimeType: file.type || null,
        sizeBytes: file.size ?? null,
      });

      await addElement({
        packageId,
        type: file.type.startsWith('video/') ? 'video' : 'picture',
        mediaId,
      });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'That picture did not go on');
    } finally {
      setAdding(false);
      if (picker.current) picker.current.value = '';
    }
  }

  return (
    <div className="q-doc">
      {/*
        * PROMISED AND SHOWN, which is the one distinction in a package and
        * the words the data model already uses for it. The headings were
        * "Deliverables" and "Elements" — one of them naming a table and the
        * other naming nothing a photographer says.
        */}
      <p className="q-label">Promised</p>
      <div className="q-pal">
        {SLOTS.map((s) => (
          <button
            key={s.type} type="button" className="q-pal-one q-pal-slot" disabled={working}
            onClick={() => onAddElement(s.type)}
            draggable={!working}
            onDragStart={(event) => {
              event.dataTransfer.setData(
                'application/x-weave-element',
                JSON.stringify({ type: s.type, deliverableId: null }),
              );
              event.dataTransfer.effectAllowed = 'copy';
            }}
          >
            <span className="q-pal-name">{s.label}</span>
          </button>
        ))}
        <button
          type="button" className="q-pal-one q-pal-slot" disabled={working}
          onClick={() => onAddElement('session')}
          draggable={!working}
          onDragStart={(event) => {
            event.dataTransfer.setData(
              'application/x-weave-element',
              JSON.stringify({ type: 'session', deliverableId: null }),
            );
            event.dataTransfer.effectAllowed = 'copy';
          }}
        >
          <span className="q-pal-name">Session</span>
        </button>
      </div>

      {catalogue.length === 0 ? (
        <p className="q-hint">
          No deliverables. The prints, frames and albums a studio makes are
          added on the Deliverables page.
        </p>
      ) : (
        <div className="q-shelf q-shelf-pal">
          {catalogue.map((d) => (
            <button
              key={d.id} type="button" className="q-del q-del-grab"
              disabled={working}
              onClick={() => onAddDeliverable(d)}
              draggable={!working}
              onDragStart={(event) => {
                /* What was picked up, read on the other side of the drop. */
                event.dataTransfer.setData(
                  'application/x-weave-element',
                  JSON.stringify({ type: 'deliverable', deliverableId: d.id }),
                );
                event.dataTransfer.effectAllowed = 'copy';
              }}
            >
              <span className="q-del-stage"><Obj d={d} /></span>
              {/* The studio's own word, exactly as typed. */}
              <span className="q-del-name">{d.name}</span>
              <span className="q-del-sub">
                {d.kind === 'digital' ? 'File' : saySize(d) ?? 'No size set'}
              </span>
            </button>
          ))}
        </div>
      )}

      <p className="q-label q-label-2">Shown</p>
      <div className="q-pal">
        {/* A photograph has to come from somewhere before it can go on. */}
        <button
          type="button" className="q-pal-one q-pal-plain"
          disabled={working || adding}
          onClick={() => picker.current?.click()}
        >
          <span className="q-pal-name">{adding ? 'Adding…' : 'Photograph'}</span>
        </button>
        <input
          ref={picker} type="file" accept="image/*,video/*" className="q-sr-file"
          onChange={(event) => { void takePicture(event.target.files); }}
        />
        {TELLING.map((t) => (
          <button
            key={t.type} type="button" className="q-pal-one q-pal-plain" disabled={working}
            onClick={() => onAddElement(t.type)}
            draggable={!working}
            onDragStart={(event) => {
              event.dataTransfer.setData(
                'application/x-weave-element',
                JSON.stringify({ type: t.type, deliverableId: null }),
              );
              event.dataTransfer.effectAllowed = 'copy';
            }}
          >
            <span className="q-pal-name">{t.label}</span>
          </button>
        ))}
      </div>
      <p className="q-hint">Drag onto the package, or click to add.</p>

      {problem && <p className="q-note q-note-bad">{problem}</p>}
    </div>
  );
}
