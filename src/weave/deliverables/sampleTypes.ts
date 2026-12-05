export const SAMPLE_FORMATS = {
  'image/jpeg': { extension: 'jpg', kind: 'image' },
  'image/png': { extension: 'png', kind: 'image' },
  'image/webp': { extension: 'webp', kind: 'image' },
  'image/avif': { extension: 'avif', kind: 'image' },
  'video/mp4': { extension: 'mp4', kind: 'video' },
  'video/webm': { extension: 'webm', kind: 'video' },
} as const;

export const SAMPLE_FORMAT_MESSAGE = 'Choose a JPEG, PNG, WebP, AVIF, MP4, or WebM file.';

export function sampleAccept(kind: 'image' | 'video'): string {
  return Object.entries(SAMPLE_FORMATS)
    .filter(([, format]) => format.kind === kind)
    .map(([mime]) => mime)
    .join(',');
}

export function sampleFormat(mimeType: string) {
  return Object.hasOwn(SAMPLE_FORMATS, mimeType)
    ? SAMPLE_FORMATS[mimeType as keyof typeof SAMPLE_FORMATS]
    : null;
}
