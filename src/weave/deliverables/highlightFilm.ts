export const FILM_FORMATS = ['landscape', 'vertical'] as const;
export type FilmFormat = typeof FILM_FORMATS[number];

export const FILM_FORMAT_DETAILS = {
  landscape: { name: 'Landscape', ratio: '16:9' },
  vertical: { name: 'Vertical', ratio: '9:16' },
};

type Runtime = { minSeconds: number; maxSeconds: number };

export type FilmOffering = {
  runtime: Runtime | null;
  formats: FilmFormat[];
};

export type FilmConfiguration = { runtime: Runtime | null; format: FilmFormat };

/** A package published under the earlier model can still state its saved terms. */
export type SavedFilmConfiguration = FilmConfiguration | { runtime: Runtime; exports: FilmFormat[]; usb: boolean };

export const DEFAULT_HIGHLIGHT_FILM: FilmOffering = {
  runtime: { minSeconds: 120, maxSeconds: 180 },
  formats: ['landscape', 'vertical'],
};

export function validateFilmOffering(offering: FilmOffering): FilmOffering {
  if (!Array.isArray(offering?.formats) || !offering.formats.length ||
      offering.formats.some((format) => !FILM_FORMATS.includes(format))) {
    throw new Error('Choose at least one video format.');
  }
  const runtime = offering.runtime;
  if (runtime !== null && !filmRuntime(runtime)) throw new Error('Enter a valid runtime in seconds.');
  return {
    runtime: runtime && { minSeconds: runtime.minSeconds, maxSeconds: runtime.maxSeconds },
    formats: FILM_FORMATS.filter((format) => offering.formats.includes(format)),
  };
}

export function configureFilm(offering: FilmOffering, format: FilmFormat): FilmConfiguration {
  if (!FILM_FORMATS.includes(format) || !offering.formats.includes(format)) {
    throw new Error('Choose a video format offered in the catalog.');
  }
  return { runtime: offering.runtime, format };
}

export function configuredFilmFormats(configuration: SavedFilmConfiguration): FilmFormat[] {
  return 'format' in configuration ? [configuration.format] : configuration.exports;
}

export function filmConfigurationKey(configuration: SavedFilmConfiguration | null | undefined): string {
  if (!configuration) return '';
  const runtime = configuration.runtime;
  const duration = runtime ? `${runtime.minSeconds}:${runtime.maxSeconds}` : '';
  const carry = 'usb' in configuration && configuration.usb ? ':usb' : '';
  return `${duration}:${configuredFilmFormats(configuration).join(',')}${carry}`;
}

export function filmRuntime(runtime: Runtime | null): string | null {
  if (!runtime) return null;
  const { minSeconds, maxSeconds } = runtime;
  if (!Number.isSafeInteger(minSeconds) || !Number.isSafeInteger(maxSeconds) || minSeconds < 1 || maxSeconds < minSeconds) return null;
  if (minSeconds % 60 === 0 && maxSeconds % 60 === 0) {
    const range = minSeconds === maxSeconds ? minSeconds / 60 : `${minSeconds / 60}–${maxSeconds / 60}`;
    return `${range} min`;
  }
  return `${minSeconds === maxSeconds ? minSeconds : `${minSeconds}–${maxSeconds}`} sec`;
}
