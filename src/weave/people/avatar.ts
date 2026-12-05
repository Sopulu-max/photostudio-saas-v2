export const AVATAR_BUCKET = 'weave-files';

export const AVATAR_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
} as const;

export function isAvatarType(type: string): type is keyof typeof AVATAR_TYPES {
  return Object.hasOwn(AVATAR_TYPES, type);
}

export type AvatarTarget = { kind: 'client' | 'team'; personId: string };
