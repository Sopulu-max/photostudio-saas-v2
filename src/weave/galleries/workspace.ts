'use server';

import { randomUUID } from 'node:crypto';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { refreshGallery } from './revalidate';
import { isGalleryUploadType, type PublicGalleryFile } from './shape';

const BUCKET = 'weave-files';

async function galleryContext(galleryId: string) {
  const who = await whoIsAsking();
  if (!who) throw new Error('Sign in first');
  const { data: gallery, error } = await db.from('galleries').select('id, booking_id')
    .eq('studio_id', who.studioId).eq('id', galleryId).maybeSingle();
  if (error || !gallery) throw new Error('Gallery not found');
  return { who, gallery };
}

export async function galleryMedia(galleryId: string): Promise<PublicGalleryFile[]> {
  const { who, gallery } = await galleryContext(galleryId);
  const { data, error } = await db.from('gallery_files')
    .select('file:files(id, name, mime_type, storage_path)')
    .eq('studio_id', who.studioId).eq('gallery_id', gallery.id)
    .order('position').order('created_at');
  if (error) throw new Error('Could not read gallery media');
  const rows = (data ?? []) as unknown as {
    file: { id: string; name: string; mime_type: string | null; storage_path: string } | null;
  }[];
  const files = rows.flatMap(({ file }) => file ? [file] : []);
  if (!files.length) return [];
  const { data: signed, error: signError } = await db.storage.from(BUCKET)
    .createSignedUrls(files.map((file) => file.storage_path), 60 * 60);
  if (signError) throw new Error('Could not load gallery media');
  const urls = new Map(signed.map((item) => [item.path, item.signedUrl]));
  return files.map((file) => ({
    id: file.id, name: file.name, mimeType: file.mime_type, url: urls.get(file.storage_path) ?? null,
  }));
}

export async function prepareGalleryUpload(input: { galleryId: string; sectionId: string; name: string; type: string }) {
  const { who, gallery } = await galleryContext(input.galleryId);
  if (!isGalleryUploadType(input.type)) throw new Error('Unsupported photo or video format');
  const { data: section } = await db.from('gallery_sections').select('id')
    .eq('studio_id', who.studioId).eq('gallery_id', gallery.id).eq('id', input.sectionId).maybeSingle();
  if (!section) throw new Error('Choose a section in this gallery');
  const suffix = input.name.replace(/[^\w.\-]+/g, '_').slice(-120);
  const path = `${who.studioId}/galleries/${gallery.id}/${randomUUID()}-${suffix}`;
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error('Could not prepare the upload');
  return { path: data.path, token: data.token };
}

export async function finishGalleryUpload(input: { galleryId: string; sectionId: string; path: string; name: string }) {
  const { who, gallery } = await galleryContext(input.galleryId);
  const prefix = `${who.studioId}/galleries/${gallery.id}/`;
  if (!input.path.startsWith(prefix) || !/^[\w.\-]+$/.test(input.path.slice(prefix.length))) {
    throw new Error('Upload does not belong to this gallery');
  }
  const { data: object, error: storageError } = await db.storage.from(BUCKET).info(input.path);
  if (storageError || !object) throw new Error('Uploaded file could not be found');
  const type = object.contentType ?? object.metadata?.mimetype ?? '';
  if (!isGalleryUploadType(type)) throw new Error('Unsupported photo or video format');
  const { error } = await db.rpc('attach_gallery_upload', {
    p_studio_id: who.studioId, p_gallery_id: gallery.id, p_section_id: input.sectionId,
    p_person_id: who.personId, p_path: input.path, p_name: input.name,
    p_mime: type, p_bytes: object.size ?? object.metadata?.size ?? null,
  });
  if (error) {
    console.error('Could not attach gallery upload:', error);
    throw new Error('Uploaded file could not be added to the gallery');
  }
}

export async function renameGallery(input: { galleryId: string; name: string }) {
  const { who, gallery } = await galleryContext(input.galleryId);
  const name = input.name.trim();
  if (!name) throw new Error('A gallery needs a name');
  const { error } = await db.from('galleries').update({ name })
    .eq('studio_id', who.studioId).eq('id', gallery.id);
  if (error) throw new Error('Could not rename gallery');
  refreshGallery(gallery.id, gallery.booking_id);
}

export async function renameGallerySection(input: { galleryId: string; sectionId: string; name: string }) {
  const { who, gallery } = await galleryContext(input.galleryId);
  const name = input.name.trim();
  if (!name) throw new Error('A section needs a name');
  const { data, error } = await db.from('gallery_sections').update({ name })
    .eq('studio_id', who.studioId).eq('gallery_id', gallery.id).eq('id', input.sectionId).select('id').maybeSingle();
  if (error || !data) throw new Error('Could not rename section');
  refreshGallery(gallery.id, gallery.booking_id);
}

/** The underlying studio file can still be needed by an order or a booking. */
export async function detachGalleryMedia(input: { galleryId: string; fileId: string }) {
  const { who, gallery } = await galleryContext(input.galleryId);
  const { error } = await db.from('gallery_files').delete()
    .eq('studio_id', who.studioId).eq('gallery_id', gallery.id).eq('file_id', input.fileId);
  if (error) throw new Error('Could not remove this file from the gallery');
  const { error: coverError } = await db.from('galleries').update({ cover_file_id: null })
    .eq('studio_id', who.studioId).eq('id', gallery.id).eq('cover_file_id', input.fileId);
  if (coverError) console.error('Could not clear gallery cover:', coverError);
  refreshGallery(gallery.id, gallery.booking_id);
}
