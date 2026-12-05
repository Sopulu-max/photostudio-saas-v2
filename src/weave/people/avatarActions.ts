'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { AVATAR_BUCKET, AVATAR_TYPES, isAvatarType, type AvatarTarget } from './avatar';
import { avatarDirectory, isAvatarPath } from './avatarStorage';

async function avatarOwner(target: AvatarTarget) {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in to change a profile picture.');
  if (target.kind !== 'client' && target.kind !== 'team') throw new Error('Profile unavailable.');

  const { data, error } = target.kind === 'client'
    ? await db.from('people').select('avatar_path, bookings!inner(id)')
      .eq('studio_id', who.studioId).eq('id', target.personId).is('joined_at', null)
      .eq('bookings.studio_id', who.studioId).limit(1, { referencedTable: 'bookings' }).maybeSingle()
    : await db.from('people').select('avatar_path')
      .eq('studio_id', who.studioId).eq('id', target.personId).not('joined_at', 'is', null).maybeSingle();

  if (error || !data) throw new Error('Profile unavailable.');
  return { studioId: who.studioId, oldPath: data.avatar_path as string | null };
}

export async function prepareAvatar(target: AvatarTarget, contentType: string) {
  const { studioId } = await avatarOwner(target);
  if (!isAvatarType(contentType)) throw new Error('Choose a JPEG, PNG, WebP, GIF, or AVIF image.');

  const path = `${avatarDirectory(studioId, target.personId)}${randomUUID()}-avatar.${AVATAR_TYPES[contentType]}`;
  const { data, error } = await db.storage.from(AVATAR_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error('Could not prepare the photo upload:', error?.message);
    throw new Error('Could not prepare the photo upload.');
  }
  return { path: data.path, token: data.token };
}

async function changeAvatar(target: AvatarTarget, studioId: string, oldPath: string | null, newPath: string | null) {
  if (oldPath !== newPath) {
    const update = db.from('people').update({ avatar_path: newPath })
      .eq('studio_id', studioId).eq('id', target.personId);
    if (target.kind === 'team') update.not('joined_at', 'is', null);
    else update.is('joined_at', null);
    if (oldPath === null) update.is('avatar_path', null);
    else update.eq('avatar_path', oldPath);

    const { data, error } = await update.select('id').maybeSingle();
    if (error) throw new Error('Could not save the profile picture.');
    if (!data) throw new Error('The profile picture changed. Reload and try again.');

    if (oldPath && isAvatarPath(studioId, oldPath, target.personId)) {
      const { error: cleanupError } = await db.storage.from(AVATAR_BUCKET).remove([oldPath]);
      if (cleanupError) console.error('Could not remove the previous profile picture:', cleanupError.name);
    }
  }

  const list = target.kind === 'client' ? '/clients' : '/team';
  revalidatePath(list);
  revalidatePath(`${list}/${target.personId}`);
}

export async function saveAvatar(target: AvatarTarget, path: string): Promise<void> {
  const { studioId, oldPath } = await avatarOwner(target);
  if (!isAvatarPath(studioId, path, target.personId)) throw new Error('Photo unavailable.');

  const { data, error } = await db.storage.from(AVATAR_BUCKET).info(path);
  if (error || !data?.contentType || !isAvatarType(data.contentType) || data.size === 0) {
    throw new Error('Could not read the uploaded image.');
  }
  await changeAvatar(target, studioId, oldPath, path);
}

export async function removeAvatar(target: AvatarTarget): Promise<void> {
  const { studioId, oldPath } = await avatarOwner(target);
  await changeAvatar(target, studioId, oldPath, null);
}
