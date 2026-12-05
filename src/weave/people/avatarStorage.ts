import 'server-only';

import { weave as db } from '@/weave/db';
import { AVATAR_BUCKET } from './avatar';

export function avatarDirectory(studioId: string, personId?: string): string {
  return personId ? `${studioId}/people/${personId}/` : `${studioId}/people/`;
}

export function isAvatarPath(studioId: string, path: string, personId?: string): boolean {
  const prefix = avatarDirectory(studioId, personId);
  if (!path.startsWith(prefix)) return false;
  const suffix = path.slice(prefix.length);
  return personId
    ? /^[\da-f-]{36}-[\w.-]*$/i.test(suffix)
    : /^[\da-f-]{36}\/[\da-f-]{36}-[\w.-]*$/i.test(suffix);
}

/** Sign pictures for profiles already read by an authenticated studio page. */
export async function avatarUrls(studioId: string, paths: (string | null)[]): Promise<Map<string, string>> {
  const ours = [...new Set(paths.filter((path): path is string => Boolean(path && isAvatarPath(studioId, path))))];
  if (ours.length === 0) return new Map();

  const { data } = await db.storage.from(AVATAR_BUCKET).createSignedUrls(ours, 60 * 60);
  const urls = new Map<string, string>();
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) urls.set(row.path, row.signedUrl);
  }
  return urls;
}
