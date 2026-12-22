import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import { hasCollectibles } from '@/data/collectibles';
import CollectiblesClient from './CollectiblesClient';
import { COLLECTIBLES_FAQ, faqPageSchema } from '@/data/page-faqs';

const TITLE = 'Coins, Banknotes and Medals in Panama City | Panama Treasures';
const DESCRIPTION = 'Coins, banknotes and medals from Panama Treasures, Panama City, with country, year, grade and prices in USD.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/collectibles' },
  // Until a real piece is published there is nothing here for a search engine to index.
  ...(hasCollectibles ? {} : { robots: { index: false, follow: true } }),
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/collectibles', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const BREADCRUMB_ID = 'https://panamatreasures.com/collectibles#breadcrumb';
const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Collectibles', item: 'https://panamatreasures.com/collectibles' },
  ],
};
const pageSchema = { '@context': 'https://schema.org', ...webPage({ path: '/collectibles', name: TITLE, description: DESCRIPTION, type: 'CollectionPage', breadcrumbId: BREADCRUMB_ID }) };

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageSchema('https://panamatreasures.com/collectibles', COLLECTIBLES_FAQ)) }} />
      <CollectiblesClient />
    </>
  );
}
