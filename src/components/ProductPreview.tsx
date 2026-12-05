import type { DeliverableSample, PhysicalSize, ShownAs } from '@/weave/deliverables/shape';

type Composition = 'coast' | 'profile' | 'study' | 'motion';

export function Artwork({ composition }: { composition: Composition }) {
  return (
    <span className="q-product-artwork" data-composition={composition}>
      <span className="q-product-artwork-field" />
      <span className="q-product-artwork-shape" />
      <span className="q-product-artwork-detail" />
    </span>
  );
}

export function SamplePhoto({ sample }: { sample?: DeliverableSample }) {
  if (!sample) return null;
  /* eslint-disable-next-line @next/next/no-img-element */
  return <img className="q-product-sample-photo" src={sample.url} alt="" loading="lazy" />;
}

export function PhysicalProduct({ size, scale, material, sample }: {
  size: PhysicalSize | null; scale: number; material: ShownAs | 'album'; sample?: DeliverableSample;
}) {
  const [width, height] = size
    ? [Math.max(1, Math.round(size.widthMm * scale)), Math.max(1, Math.round(size.heightMm * scale))]
    : [58, 68];

  return (
    <span className="q-product-physical" data-material={material}>
      <span className="q-product-physical-face">
        {/* Intrinsic dimensions keep the product proportional across browsers. */}
        <canvas className="q-product-size" width={width} height={height} />
        {material === 'album' ? <span className="q-product-album-inset" /> : <Artwork composition="coast" />}
        <SamplePhoto sample={sample} />
      </span>
    </span>
  );
}

export function SizePreview({ size, spanMm, material, sample }: {
  size: PhysicalSize; spanMm: number; material: ShownAs | 'album'; sample?: DeliverableSample;
}) {
  return (
    <span className="q-product-stage q-product-size-stage" data-physical aria-hidden="true">
      <PhysicalProduct size={size} scale={84 / spanMm} material={material} sample={sample} />
    </span>
  );
}
