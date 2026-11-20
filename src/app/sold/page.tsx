import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { watches } from '@/data/watches';
import { soldWatches } from '@/lib/sold';
import { absolute, webPage, watchImage } from '@/lib/schema';
import SoldClient from './SoldClient';

// Rendered on request, not prerendered. A prerendered /sold with nothing sold is a static file, and Cloudflare serves a
// static file with status 200 even though Next recorded it as a 404 (a soft 404: the 404 page under HTTP 200). On the
// edge, notFound() answers a real 404, and once a piece is sold the same route serves the archive.
export const dynamic = 'force-dynamic';
export const runtime = 'edge';

const TITLE = 'Sold Watches — Pieces We Have Sold in Panama City | Panama Treasures';
const DESCRIPTION = 'Watches that have passed through Panama Treasures, Panama City: brand, model and reference of each sold piece. Ask us for a similar one.';

// With nothing sold there is nothing to archive: the page does not exist (and the sitemap and footer do not mention it).
export function generateMetadata(): Metadata {
  if (soldWatches(watches).length === 0) {
    return { title: { absolute: '404 — Panama Treasures' }, robots: { index: false } };
  }
  return {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: '/sold' },
    openGraph: { title: TITLE, description: DESCRIPTION, url: '/sold', type: 'website', siteName: 'Panama Treasures' },
  };
}

export default function SoldPage() {
  const sold = soldWatches(watches);
  if (sold.length === 0) notFound();

  const breadcrumbId = absolute('/sold') + '#breadcrumb';
  const listSchema = {
    '@context': 'https://schema.org',
    ...webPage({ path: '/sold', name: 'Sold watches', description: DESCRIPTION, type: 'CollectionPage', breadcrumbId }),
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: sold.length,
      itemListElement: sold.map((w, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absolute(`/product/${w.slug}`),
        name: `${w.brand} ${w.model} ${w.reference}`,
        image: watchImage(w),
      })),
    },
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absolute('/') },
      { '@type': 'ListItem', position: 2, name: 'Sold pieces', item: absolute('/sold') },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <SoldClient watches={sold} />
    </>
  );
}
