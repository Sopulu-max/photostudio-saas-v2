'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from 'react';
import { DeliverableDetails, DeliverableSampleView } from '@/components/DeliverableDetails';
import { SizePreview } from '@/components/ProductPreview';
import { createClient } from '@/lib/supabase/client';
import {
  amendDeliverable, prepareDeliverableSample, recordDeliverableSample, removeDeliverable, removeDeliverableSample,
} from '@/weave/deliverables/actions';
import { SAMPLE_FORMAT_MESSAGE, sampleAccept, sampleFormat } from '@/weave/deliverables/sampleTypes';
import { FRAMED_PRINT_SIZES } from '@/weave/deliverables/library';
import { DELIVERABLE_CATEGORIES, physicalSize, saySize, sizeKey, validDimension, type Deliverable, type DeliverableCategory, type DeliverableSample, type PhysicalSize, type ShownAs } from '@/weave/deliverables/shape';
import { DEFAULT_HIGHLIGHT_FILM } from '@/weave/deliverables/highlightFilm';
import { FilmBuilder } from './FilmBuilder';

function inches(mm: number | null) {
  if (mm === null) return '';
  const standard = Number((mm / 25.4).toFixed(1));
  return String(Math.round(standard * 25.4) === mm ? standard : Number((mm / 25.4).toFixed(2)));
}

function millimetres(inches: string): number | null {
  return inches === '' ? null : Math.round(Number(inches) * 25.4);
}

export function DeliverableEditor({ product, samples }: { product: Deliverable; samples: DeliverableSample[] }) {
  const router = useRouter();
  const photoPicker = useRef<HTMLInputElement>(null);
  const videoPicker = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(product.kind);
  const [category, setCategory] = useState(product.category);
  const [shownAs, setShownAs] = useState<ShownAs | null>(product.shownAs);
  const [sizes, setSizes] = useState(() => [product, ...(product.additionalSizes ?? [])].map((size, id) => ({
    id, width: inches(size.widthMm), height: inches(size.heightMm),
  })));
  const nextSizeId = useRef(sizes.length);
  const [configureHighlight, setConfigureHighlight] = useState(false);
  const [offering, setOffering] = useState(product.highlightFilm ?? DEFAULT_HIGHLIGHT_FILM);
  const details = useRef<HTMLDetailsElement>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [working, start] = useTransition();
  const editFilm = Boolean(product.highlightFilm || configureHighlight);
  const sample = samples.find(({ kind }) => kind === 'video') ?? samples[0];
  const previewPhoto = samples.find((item) => item.kind === 'image');
  const sizePreviews = sizes.flatMap(({ width, height }) => {
    const size = physicalSize({ widthMm: millimetres(width), heightMm: millimetres(height) });
    return size && validDimension(size.widthMm) && validDimension(size.heightMm) ? [size] : [];
  });
  const previewSpan = sizePreviews.reduce((span, size) => Math.max(span, size.widthMm, size.heightMm), 1);
  const suggestions = shownAs === 'framed' ? FRAMED_PRINT_SIZES.filter((preset) =>
    !sizePreviews.some((size) => sizeKey(size) === sizeKey(preset)),
  ) : [];

  function addSize(size?: PhysicalSize) {
    const draft = { id: nextSizeId.current++, width: inches(size?.widthMm ?? null), height: inches(size?.heightMm ?? null) };
    setSizes((current) => current.length === 1 && !current[0].width && !current[0].height && size ? [draft] : [...current, draft]);
  }

  function removeSize(id: number) {
    const empty = { id: nextSizeId.current++, width: '', height: '' };
    setSizes((current) => current.length === 1 ? [empty] : current.filter((size) => size.id !== id));
  }

  function run(action: () => Promise<void>) {
    setProblem(null);
    setStatus(null);
    start(async () => {
      try {
        await action();
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not update the deliverable.');
      }
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const widthMm = kind === 'physical' ? millimetres(sizes[0].width) : null;
    const heightMm = kind === 'physical' ? millimetres(sizes[0].height) : null;
    if ([widthMm, heightMm].some((size) => size !== null && !validDimension(size))) {
      setProblem('Enter valid dimensions.');
      return;
    }
    const additionalSizes: PhysicalSize[] = [];
    if (kind === 'physical') {
      for (const row of sizes.slice(1)) {
        const size = physicalSize({ widthMm: millimetres(row.width), heightMm: millimetres(row.height) });
        if (!size || !validDimension(size.widthMm) || !validDimension(size.heightMm)) {
          setProblem('Enter a valid width and height for each size.');
          return;
        }
        additionalSizes.push(size);
      }
    }

    run(async () => {
      await amendDeliverable({
        deliverableId: product.id,
        name: String(form.get('name') ?? ''),
        category,
        description: String(form.get('description') ?? ''),
        unitLabel: String(form.get('unit') ?? ''),
        kind,
        widthMm, heightMm, additionalSizes, shownAs,
        highlightFilm: editFilm ? offering : undefined,
      });
      setStatus('Saved.');
    });
  }

  function upload(files: File[]) {
    if (files.length === 0) return;
    if (files.some((file) => !sampleFormat(file.type))) {
      setProblem(SAMPLE_FORMAT_MESSAGE);
      return;
    }
    run(async () => {
      const storage = createClient().storage.from('weave-files');
      for (const file of files) {
        const { path, token } = await prepareDeliverableSample(product.id, file.type);
        const { error } = await storage.uploadToSignedUrl(path, token, file, { contentType: file.type });
        if (error) throw new Error('Could not upload the sample.');
        await recordDeliverableSample(product.id, path);
      }
      setStatus('Samples added.');
    });
  }

  function takeSamples(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    upload(files);
  }

  const sampleActions = (
    <div className="q-row q-row-sm">
      <button type="button" className="q-btn q-btn-secondary q-btn-sm" disabled={working}
        onClick={() => photoPicker.current?.click()}>Add photo sample</button>
      <button type="button" className="q-btn q-btn-secondary q-btn-sm" disabled={working}
        onClick={() => videoPicker.current?.click()}>Add video sample</button>
    </div>
  );

  return (
    <div className={editFilm ? 'q-film-editor' : 'q-product-editor'}>
      <div className="q-stack q-stack-md">
        <form className={editFilm ? 'q-stack q-stack-sm' : 'q-card q-stack q-stack-sm'} onSubmit={save}>
          {editFilm && <FilmBuilder offering={offering} onChange={setOffering} sample={sample} working={working} />}
          <details ref={details} open={!editFilm || undefined} className={editFilm ? 'q-film-edit-details' : 'q-product-edit-details'}>
            <summary className="q-reading">Product details</summary>
            <div className="q-stack q-stack-sm">
              <label className="q-auth-field">
                <span className="q-label">Name</span>
                <input className="q-input" name="name" defaultValue={product.name} required disabled={working}
                  onInvalid={() => { if (details.current) details.current.open = true; }} />
              </label>
              <div className="q-product-fields">
                <label className="q-auth-field">
                  <span className="q-label">Category</span>
                  <select className="q-input" value={category ?? ''} disabled={working || editFilm}
                    onChange={(event) => setCategory((event.target.value || null) as DeliverableCategory | null)}>
                    <option value="">Uncategorized</option>
                    {Object.entries(DELIVERABLE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="q-auth-field">
                  <span className="q-label">Delivery type</span>
                  <select className="q-input" value={kind} onChange={(event) => setKind(event.target.value as Deliverable['kind'])} disabled={working || editFilm}>
                    <option value="physical">Physical item</option>
                    <option value="digital">Digital file</option>
                  </select>
                </label>
              </div>
              <label className="q-auth-field">
                <span className="q-label">Client-facing description</span>
                <textarea className="q-input" name="description" rows={3} defaultValue={product.description ?? ''} disabled={working} />
              </label>
              <label className="q-auth-field">
                <span className="q-label">Unit</span>
                <input className="q-input" name="unit" placeholder="Album, film, print" defaultValue={product.unitLabel ?? ''} disabled={working} />
              </label>
              {kind === 'physical' && (
                <div className="q-stack q-stack-sm">
                  <label className="q-auth-field">
                    <span className="q-label">Preview style</span>
                    <select className="q-input" value={shownAs ?? ''} disabled={working}
                      onChange={(event) => setShownAs((event.target.value || null) as ShownAs | null)}>
                      <option value="">Default</option>
                      <option value="print">Print</option>
                      <option value="framed">Framed</option>
                      <option value="canvas">Canvas</option>
                    </select>
                  </label>
                  <fieldset className="q-product-size-fields q-stack q-stack-sm">
                    <legend className="q-reading">Sizes</legend>
                    {sizes.map((row, index) => (
                      <div className="q-product-size-row" key={row.id} role="group" aria-label={index === 0 ? 'Default size' : `Size ${index + 1}`}>
                        {(['width', 'height'] as const).map((axis) => (
                          <label className="q-auth-field" key={axis}>
                            <span className="q-label">{axis === 'width' ? 'Width (in)' : 'Height (in)'}</span>
                            <input className="q-input" type="number" min="0.04" step="any" value={row[axis]} disabled={working}
                              onChange={(event) => {
                                const value = event.target.value;
                                setSizes((current) => current.map((size) => size.id === row.id ? { ...size, [axis]: value } : size));
                              }} />
                          </label>
                        ))}
                        {(sizes.length > 1 || row.width || row.height) && (
                          <button type="button" className="q-btn q-btn-ghost q-btn-sm" aria-label={`Remove size ${index + 1}`}
                            disabled={working} onClick={() => removeSize(row.id)}>Remove</button>
                        )}
                      </div>
                    ))}
                    <div className="q-row q-row-sm">
                      {suggestions.map((size) => (
                        <button key={sizeKey(size)} type="button" className="q-btn q-btn-secondary q-btn-sm"
                          disabled={working} onClick={() => addSize(size)}>Add {saySize(size)}</button>
                      ))}
                      <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working || sizePreviews.length === 0}
                        onClick={() => addSize()}>Add custom size</button>
                    </div>
                  </fieldset>
                </div>
              )}
              {!editFilm && category === 'video' && kind === 'digital' && (
                <button type="button" className="q-btn q-btn-secondary q-btn-sm q-self-start" disabled={working}
                  onClick={() => setConfigureHighlight(true)}>Set up digital video</button>
              )}
            </div>
          </details>
          <div className="q-row q-row-sm">
            <button type="submit" className="q-btn q-btn-primary" disabled={working}>Save details</button>
            {editFilm && sampleActions}
            {configureHighlight && !product.highlightFilm && (
              <button type="button" className="q-btn q-btn-ghost" disabled={working}
                onClick={() => { setOffering(DEFAULT_HIGHLIGHT_FILM); setConfigureHighlight(false); }}>Cancel setup</button>
            )}
          </div>
        </form>
        <input ref={photoPicker} type="file" multiple className="q-sr-file" aria-label="Photo samples" tabIndex={-1}
          accept={sampleAccept('image')} onChange={takeSamples} />
        <input ref={videoPicker} type="file" multiple className="q-sr-file" aria-label="Video samples" tabIndex={-1}
          accept={sampleAccept('video')} onChange={takeSamples} />
        {(!editFilm || samples.length > 0) && (
          <section className={editFilm ? 'q-stack q-stack-sm' : 'q-card q-stack q-stack-sm'}>
            <div className="q-row q-row-between">
              <h2 className="q-reading">Samples</h2>
              {!editFilm && sampleActions}
            </div>
            {samples.length === 0 ? <p className="q-note">No samples</p> : (
              <div className="q-product-samples">
                {samples.map((sample, index) => (
                  <div key={sample.id} className="q-stack q-stack-xs">
                    <DeliverableSampleView sample={sample} name={product.name} />
                    <button type="button" className="q-btn q-btn-ghost q-btn-xs q-self-start" disabled={working}
                      aria-label={`Remove sample ${index + 1}`}
                      onClick={() => run(() => removeDeliverableSample(product.id, sample.id))}>Remove</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <div className="q-row q-row-sm">
          {confirmRemove ? (
            <>
              <span className="q-note">Remove {product.name}?</span>
              <button type="button" className="q-btn q-btn-danger q-btn-sm" disabled={working} onClick={() => run(async () => {
                await removeDeliverable({ deliverableId: product.id });
                router.push('/deliverables');
              })}>Remove deliverable</button>
              <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working}
                onClick={() => setConfirmRemove(false)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working}
              onClick={() => setConfirmRemove(true)}>Remove deliverable</button>
          )}
        </div>
        {working && <p className="q-note" role="status">Updating deliverable…</p>}
        {status && <p className="q-note" role="status">{status}</p>}
        {problem && <p className="q-note q-note-bad" role="alert">{problem}</p>}
      </div>
      {!editFilm && (
        <section className="q-card q-stack q-stack-sm q-product-preview">
          <h2 className="q-section-title">Client preview</h2>
          <DeliverableDetails product={product} samples={samples} />
          {kind === 'physical' && sizePreviews.length > 0 && (
            <div className="q-stack q-stack-xs">
              <h3 className="q-reading">Size comparison</h3>
              <ul className="q-product-size-grid">
                {sizePreviews.map((size, index) => (
                  <li key={index} className="q-product-size-option">
                    <SizePreview size={size} spanMm={previewSpan}
                      material={shownAs ?? (product.libraryKey === 'linen-album-12x12' ? 'album' : 'print')}
                      sample={previewPhoto} />
                    <span className="q-product-tile-spec">{saySize(size)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
