import { notFound, redirect } from 'next/navigation';
import { openGallery } from '@/weave/galleries/actions';
import { whatIsForSale } from '@/weave/store/actions';
import { scenesForGallery } from '@/weave/store/scenes';
import { saleOptions, storeAcceptsFile } from '@/weave/store/shape';
import { PrintStore } from './PrintStore';

export const dynamic = 'force-dynamic';

export default async function GalleryStorePage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ photo?: string }>;
}) {
  const { token } = await params;
  const [{ photo }, gallery] = await Promise.all([searchParams, openGallery(token)]);
  if (!gallery) notFound();
  if ('locked' in gallery) redirect(`/g/${token}`);

  const [list, scenes] = await Promise.all([whatIsForSale(token), scenesForGallery(token)]);
  if (!list) notFound();
  const files = gallery.files.filter((file) => file.url && storeAcceptsFile('digital', file.mimeType));
  const products = list.products.filter((product) => saleOptions(product).length > 0);
  const { name, studioName, coverFileId, design } = gallery;
  return <PrintStore gallery={{ token, name, studioName, coverFileId, design }} files={files}
    products={products} scenes={scenes}
    initialFileId={typeof photo === 'string' ? photo : undefined} />;
}
