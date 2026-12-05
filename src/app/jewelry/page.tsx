import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import { hasJewelry } from '@/data/jewelry';
import JewelryClient from './JewelryClient';
import { JEWELRY_FAQ, faqPageSchema } from '@/data/page-faqs';

const TITLE = 'Jewelry and Gems in Panama City | Panama Treasures';
const DESCRIPTION = 'Jewelry and gemstones from Panama Treasures, Panama City: rings, necklaces, bracelets and loose stones, with prices in USD.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/jewelry' },
  // Until the shop has loaded real pieces there is nothing here for a search engine to index.
  ...(hasJewelry ? {} : { robots: { index: false, follow: true } }),
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/jewelry', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const BREADCRUMB_ID = 'https://panamatreasures.com/jewelry#breadcrumb';
const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Jewelry and gems', item: 'https://panamatreasures.com/jewelry' },
  ],
};
const pageSchema = { '@context': 'https://schema.org', ...webPage({ path: '/jewelry', name: TITLE, description: DESCRIPTION, type: 'CollectionPage', breadcrumbId: BREADCRUMB_ID }) };

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageSchema('https://panamatreasures.com/jewelry', JEWELRY_FAQ)) }} />
      <JewelryClient />
    </>
  );
}
