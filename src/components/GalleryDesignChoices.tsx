import { useId, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Artwork } from '@/components/ProductPreview';
import { GALLERY_COVER_COUNTS, type GalleryDesign } from '@/weave/galleries/shape';

const PALETTES = [['paper', 'Paper'], ['midnight', 'Midnight'], ['cobalt', 'Cobalt'], ['rose', 'Rose']] as const;
const TYPE = [['modern', 'Modern'], ['editorial', 'Editorial'], ['mono', 'Studio mono']] as const;
const GRIDS = [['story', 'Story'], ['tiles', 'Tiles'], ['columns', 'Columns']] as const;
const COVERS = [['single', 'Single image'], ['split', 'Split image'], ['filmstrip', 'Filmstrip']] as const;
const COMPOSITIONS = ['coast', 'profile', 'study', 'motion'] as const;

export function VisualChoices<Value extends string>({ label, name, options, value, onChange, render, compact }: {
  label: string;
  name: string;
  options: readonly (readonly [Value, string])[];
  value: Value;
  onChange: (value: Value) => void;
  render: (value: Value) => ReactNode;
  compact?: boolean;
}) {
  return (
    <fieldset className="q-gallery-choice-group">
      <legend className="q-label">{label}</legend>
      <div className="q-gallery-choices" data-compact={compact || undefined}>
        {options.map(([key, title]) => (
          <label className="q-gallery-choice" key={key}>
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
            <span className="q-gallery-choice-visual" aria-hidden="true">
              {render(key)}
              <Check className="q-gallery-choice-check" size={15} strokeWidth={2.5} />
            </span>
            <span className="q-gallery-choice-name">{title}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function GalleryFrame({ index, source }: { index: number; source?: string }) {
  return (
    <span className="q-gallery-frame">
      {source ? (
        // Package media uses signed URLs issued for this studio.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="q-product-sample-photo" src={source} alt="" />
      ) : <Artwork composition={COMPOSITIONS[index % COMPOSITIONS.length]} />}
    </span>
  );
}

export function CoverFrames({ style, images = [] }: { style: GalleryDesign['coverStyle']; images?: string[] }) {
  return (
    <span className={`q-gallery-cover-sample q-gal-cover-${style}`} aria-hidden="true">
      <span className="q-gal-cover-set">
        {Array.from({ length: GALLERY_COVER_COUNTS[style] }, (_, index) => (
          <GalleryFrame key={index} index={index} source={images[index]} />
        ))}
      </span>
    </span>
  );
}

export function PhotoGrid({ grid, images = [], onOpen }: {
  grid: GalleryDesign['grid']; images?: string[]; onOpen?: (index: number) => void;
}) {
  return (
    <span className="q-gallery-grid-sample" data-layout={grid}>
      {Array.from({ length: grid === 'tiles' ? 6 : 4 }, (_, index) => onOpen ? (
        <button key={index} type="button" className="q-gallery-grid-photo" aria-label={`Preview photo ${index + 1}`}
          onClick={() => onOpen(index)}>
          <GalleryFrame index={index} source={images[index]} />
        </button>
      ) : <GalleryFrame key={index} index={index} />)}
    </span>
  );
}

export function GalleryDesignChoices({ design, onDesign }: {
  design: GalleryDesign; onDesign: (patch: Partial<GalleryDesign>) => void;
}) {
  const id = useId();
  return (
    <>
    <VisualChoices label="Palette" name={id + "-palette"} options={PALETTES} value={design.theme}
      onChange={(theme) => onDesign({ theme })} render={(theme) => (
        <span className={`q-gallery-swatch q-gal-theme-${theme}`} data-surface="client">Aa</span>
      )} />
    <VisualChoices label="Type" name={id + "-type"} options={TYPE} value={design.font}
      onChange={(font) => onDesign({ font })} render={(font) => (
        <span className={`q-gallery-type-sample q-gal-font-${font}`}><span className="q-gal-main">Aa</span></span>
      )} />
    <VisualChoices label="Grid" name={id + "-grid"} options={GRIDS} value={design.grid}
      onChange={(grid) => onDesign({ grid })} render={(grid) => <PhotoGrid grid={grid} />} />
    <VisualChoices label="Cover" name={id + "-cover"} options={COVERS} value={design.coverStyle}
      onChange={(coverStyle) => onDesign({ coverStyle })} render={(style) => <CoverFrames style={style} />} />
    </>
  );
}
