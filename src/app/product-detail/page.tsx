import { permanentRedirect } from 'next/navigation';
import { getWatchBySlug } from '@/data/watches';

export const runtime = 'edge';

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function ProductDetailRedirect({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const { slug } = await searchParams;
  if (slug && getWatchBySlug(slug)) {
    permanentRedirect(`/product/${slug}`);
  }
  permanentRedirect('/collection');
}
