import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import JewelryCompareClient from './JewelryCompareClient';

const TITLE = 'Compare Jewelry and Gems — Panama Treasures';
const DESCRIPTION = 'Compare up to four jewelry pieces or gems side by side: price, material, weight, stones, certificate and box. Panama Treasures, Panama City.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/jewelry/compare' },
  // The content is whatever is in the query string: nothing stable for a search engine, and permutations would duplicate the piece pages.
  robots: { index: false, follow: true },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/jewelry/compare', type: 'website' },
};

const pageSchema = { '@context': 'https://schema.org', ...webPage({ path: '/jewelry/compare', name: TITLE, description: DESCRIPTION }) };

export default function ComparePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <JewelryCompareClient />
    </>
  );
}
