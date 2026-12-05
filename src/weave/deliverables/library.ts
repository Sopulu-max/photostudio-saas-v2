import type { Deliverable, PhysicalSize } from './shape';

// Finished products follow the lab catalog families used by Bay Photo and Mpix.
export const PRINTING_FAMILIES = {
  prints: 'Prints',
  'wall-displays': 'Wall displays',
  'albums-and-books': 'Albums & books',
} as const;

type PrintingFamily = keyof typeof PRINTING_FAMILIES;

export const FRAMED_PRINT_SIZES: readonly PhysicalSize[] = [
  { widthMm: 203, heightMm: 254 },
  { widthMm: 305, heightMm: 305 },
  { widthMm: 305, heightMm: 406 },
];

type Starter = Omit<Deliverable, 'id' | 'position' | 'libraryKey' | 'category' | 'additionalSizes'> & {
  key: string;
} & (
  | { category: 'printing'; family: PrintingFamily; suggestedSizes?: readonly PhysicalSize[] }
  | { category: Exclude<Deliverable['category'], 'printing' | null>; family?: never; suggestedSizes?: never }
);

export const DELIVERABLE_LIBRARY: readonly Starter[] = [
  {
    key: 'edited-image', name: 'Edited digital image', category: 'photography', kind: 'digital',
    description: 'One edited, high-resolution photograph delivered as a JPEG.', unitLabel: 'Image',
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'retouched-portrait', name: 'Retouched portrait', category: 'photography', kind: 'digital',
    description: 'One portrait with detailed retouching, delivered as a high-resolution JPEG.', unitLabel: 'Portrait',
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'digital-contact-sheet', name: 'Digital contact sheet', category: 'photography', kind: 'digital',
    description: 'One digital sheet of photographic thumbnails arranged in a grid.', unitLabel: 'Contact sheet',
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'vertical-reel', name: 'Vertical reel', category: 'video', kind: 'digital',
    description: 'One edited vertical video delivered as an MP4.', unitLabel: 'Video',
    highlightFilm: { runtime: null, formats: ['vertical'] },
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'widescreen-video', name: 'Widescreen video', category: 'video', kind: 'digital',
    description: 'One edited widescreen video delivered as an MP4.', unitLabel: 'Video',
    highlightFilm: { runtime: null, formats: ['landscape'] },
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'photo-slideshow', name: 'Photo slideshow', category: 'video', kind: 'digital',
    description: 'One MP4 video made from a sequence of still photographs.', unitLabel: 'Slideshow',
    highlightFilm: { runtime: null, formats: ['landscape'] },
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'photographic-print', name: 'Photographic print', category: 'printing', family: 'prints', kind: 'physical',
    description: 'One unframed image printed on photographic paper.', unitLabel: 'Print',
    widthMm: 203, heightMm: 254, shownAs: 'print',
  },
  {
    key: 'framed-print-8x10', name: 'Framed print', category: 'printing', family: 'wall-displays', kind: 'physical',
    description: 'One photographic print in a black frame, ready to hang.', unitLabel: 'Framed print',
    ...FRAMED_PRINT_SIZES[0], shownAs: 'framed', suggestedSizes: FRAMED_PRINT_SIZES,
  },
  {
    key: 'canvas-gallery-wrap', name: 'Canvas gallery wrap', category: 'printing', family: 'wall-displays', kind: 'physical',
    description: 'One image printed on canvas and wrapped around a stretcher frame.', unitLabel: 'Canvas wrap',
    widthMm: 406, heightMm: 508, shownAs: 'canvas',
  },
  {
    key: 'linen-album-12x12', name: '12×12 linen album', category: 'printing', family: 'albums-and-books', kind: 'physical',
    description: 'One 12×12-inch lay-flat album with a linen cover and 20 spreads.', unitLabel: 'Album',
    widthMm: 305, heightMm: 305, shownAs: null,
  },
  {
    key: 'album-layout', name: 'Album layout', category: 'design', kind: 'digital',
    description: 'One designed album layout delivered as a PDF proof for review.', unitLabel: 'Layout',
    widthMm: null, heightMm: null, shownAs: null,
  },
  {
    key: 'photo-card-layout', name: 'Photo card design', category: 'design', kind: 'digital',
    description: 'One personalized photo card design delivered as a print-ready PDF.', unitLabel: 'Design',
    widthMm: null, heightMm: null, shownAs: null,
  },
];
