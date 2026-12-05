import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { galleryActivityForStudio, galleryForStudio } from '@/weave/galleries/actions';
import { galleryMedia } from '@/weave/galleries/workspace';
import { priceLists } from '@/weave/store/actions';
import { GalleryWorkspace } from './GalleryWorkspace';

export const dynamic = 'force-dynamic';

export default async function GalleryWorkspacePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ panel?: string }>;
}) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  const [{ id }, { panel }] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const gallery = await galleryForStudio(id);
  if (!gallery) notFound();
  const [media, activity, lists, request] = await Promise.all([
    galleryMedia(id), galleryActivityForStudio(id), priceLists(), headers(),
  ]);
  const host = request.get('x-forwarded-host') ?? request.get('host') ?? 'localhost:3000';
  const protocol = request.get('x-forwarded-proto') ?? (/(^|\.)localhost(?::\d+)?$/.test(host) ? 'http' : 'https');
  const initialPanel = panel === 'sharing' || panel === 'activity' ? panel : 'media';
  return <GalleryWorkspace key={initialPanel} initialPanel={initialPanel} gallery={gallery} media={media} activity={activity} lists={lists}
    studioName={who.studioName} origin={`${protocol}://${host}`} today={new Date().toISOString().slice(0, 10)} />;
}
