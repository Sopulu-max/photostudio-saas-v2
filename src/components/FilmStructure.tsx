import { FILM_FORMAT_DETAILS, filmRuntime, type FilmConfiguration, type FilmFormat } from '@/weave/deliverables/highlightFilm';
import type { DeliverableSample } from '@/weave/deliverables/shape';

export function FilmFormatPicker({ formats, selected, onSelect, disabled }: {
  formats: readonly FilmFormat[];
  selected: FilmFormat;
  onSelect: (format: FilmFormat) => void;
  disabled?: boolean;
}) {
  return (
    <div className="q-pick q-self-start" role="group" aria-label="Video format">
      {formats.map((format) => (
        <button key={format} type="button" aria-pressed={selected === format} disabled={disabled}
          className={selected === format ? 'q-pick-one q-pick-on' : 'q-pick-one'} onClick={() => onSelect(format)}>
          {FILM_FORMAT_DETAILS[format].name}
        </button>
      ))}
    </div>
  );
}

export function FilmStructure({ runtime, format, sample, compact, playing }: {
  runtime: FilmConfiguration['runtime'];
  format: FilmFormat;
  sample?: DeliverableSample;
  compact?: boolean;
  playing?: boolean;
}) {
  const { name, ratio } = FILM_FORMAT_DETAILS[format];
  const duration = filmRuntime(runtime);

  return (
    <figure className={compact ? 'q-film-structure q-film-compact' : 'q-film-structure'} aria-label="Digital video preview">
      <div className={`q-film-object-shape q-film-shape-${format}`}>
        {sample?.kind === 'video' && (
          <video key={`${sample.id}-${format}-${Boolean(playing)}`} src={sample.url} preload="metadata"
            playsInline muted={!playing} controls={playing} autoPlay={playing} aria-label={`${name} video sample`} />
        )}
        {sample?.kind === 'image' && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={sample.url} alt="" />
        )}
        {!playing && <span className="q-film-frame-ratio" aria-hidden="true">{ratio}</span>}
      </div>
      <figcaption className="q-film-caption">
        <span>{name} MP4 · {ratio}{duration && ` · ${duration}`}</span>
      </figcaption>
    </figure>
  );
}
