import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { allGalleries, galleryTemplates } from '@/weave/galleries/actions';
import { GalleryLibrary } from './GalleryLibrary';

export const dynamic = 'force-dynamic';

export default async function GalleriesPage() {
  if (!await whoIsAsking()) redirect('/login');
  const [galleries, templates] = await Promise.all([allGalleries(), galleryTemplates()]);
  return <GalleryLibrary galleries={galleries} templates={templates} today={new Date().toISOString().slice(0, 10)} />;
}
