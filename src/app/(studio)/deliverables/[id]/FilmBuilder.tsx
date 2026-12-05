'use client';

import { useState } from 'react';
import { FilmFormatPicker, FilmStructure } from '@/components/FilmStructure';
import { FILM_FORMATS, type FilmFormat, type FilmOffering } from '@/weave/deliverables/highlightFilm';
import type { DeliverableSample } from '@/weave/deliverables/shape';

export function FilmBuilder({ offering, onChange, sample, working }: {
  offering: FilmOffering;
  onChange: (offering: FilmOffering) => void;
  sample?: DeliverableSample;
  working: boolean;
}) {
  const [format, setFormat] = useState<FilmFormat>(offering.formats[0] ?? 'landscape');
  const [playing, setPlaying] = useState(false);
  const [maximum, setMaximum] = useState(() => {
    const runtime = offering.runtime;
    return runtime && runtime.maxSeconds !== runtime.minSeconds ? String(runtime.maxSeconds) : '';
  });
  const minimum = offering.runtime?.minSeconds ?? '';

  return (
    <section className="q-film-builder" aria-label="Digital video builder">
      <div className="q-stack q-stack-xs">
        <FilmFormatPicker formats={FILM_FORMATS} selected={format} disabled={working}
          onSelect={(next) => { setPlaying(false); setFormat(next); }} />
        <FilmStructure runtime={offering.runtime} format={format} sample={sample} playing={playing} />
        {sample?.kind === 'video' && (
          <button type="button" className="q-btn q-btn-secondary q-btn-sm q-self-start"
            onClick={() => setPlaying(!playing)}>
            {playing ? 'Close sample player' : 'Play video sample'}
          </button>
        )}
      </div>
      <div className="q-stack q-stack-sm q-film-inspector">
        <label className="q-row q-row-sm q-film-option">
          <input type="checkbox" checked={offering.formats.includes(format)} disabled={working}
            onChange={(event) => onChange({ ...offering, formats: FILM_FORMATS.filter((candidate) =>
              candidate === format ? event.target.checked : offering.formats.includes(candidate)) })} />
          Available in packages
        </label>
        <h2 className="q-reading">Runtime (optional)</h2>
        <div className="q-product-fields">
          <label className="q-auth-field">
            <span className="q-label">Runtime (sec)</span>
            <input className="q-input" type="number" min="1" step="1" disabled={working}
              value={minimum} onChange={(event) => {
                const value = event.target.value;
                if (!value) setMaximum('');
                onChange({ ...offering, runtime: value ? {
                  minSeconds: Number(value), maxSeconds: Number(maximum || value),
                } : null });
              }} />
          </label>
          <label className="q-auth-field">
            <span className="q-label">Maximum (sec)</span>
            <input className="q-input" type="number" min={minimum || 1} step="1" disabled={working || minimum === ''}
              value={maximum} onChange={(event) => {
                const value = event.target.value;
                setMaximum(value);
                onChange({ ...offering, runtime: { minSeconds: Number(minimum), maxSeconds: Number(value || minimum) } });
              }} />
          </label>
        </div>
      </div>
    </section>
  );
}
