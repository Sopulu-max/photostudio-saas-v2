import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { publicStoreForSlug } from '@/weave/store/actions';
import type { PriceList, Product } from '@/weave/store/shape';
import { IndependentPrintStore } from './PrintStore';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const store = await publicStoreForSlug(slug);
  return { title: store ? `Print Store · ${store.studioName}` : 'Print Store' };
}

const demoProducts: Product[] = [
  {
    id: 'demo-framed-8x10', name: '8 × 10 framed print', kind: 'physical', price: 2500000,
    currency: 'NGN', position: 0, shownAs: 'framed', size: { widthMm: 203, heightMm: 254 }, variants: [],
  },
  {
    id: 'demo-framed-12x16', name: '12 × 16 framed print', kind: 'physical', price: 4000000,
    currency: 'NGN', position: 1, shownAs: 'framed', size: { widthMm: 305, heightMm: 406 }, variants: [],
  },
];

const demoList: PriceList = {
  id: 'demo-print-list', name: 'Demonstration catalogue', isDefault: false, products: demoProducts,
};

export default async function PublicPrintStorePage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ demo?: string }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const store = await publicStoreForSlug(slug);
  if (!store) notFound();
  const demo = search.demo === '1';
  return <IndependentPrintStore {...store} list={demo ? demoList : store.list} demo={demo} />;
}
