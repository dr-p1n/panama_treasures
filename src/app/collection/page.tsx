import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import CollectionClient from './CollectionClient';

const TITLE = 'Luxury Watches in Panama City — Rolex, Cartier, Omega | Panama Treasures';
const DESCRIPTION = '75+ verified pre-owned luxury watches in Panama City: Rolex, Cartier, Omega, Longines, TAG Heuer, Tudor & more. Authenticated by experts.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/collection' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/collection',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

const BREADCRUMB_ID = 'https://panamatreasures.com/collection#breadcrumb';

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Collection', item: 'https://panamatreasures.com/collection' },
  ],
};

const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/collection',
    name: TITLE,
    description: DESCRIPTION,
    type: 'CollectionPage',
    breadcrumbId: BREADCRUMB_ID,
  }),
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }}
      />
      <CollectionClient />
    </>
  );
}
