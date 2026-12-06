import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import CollectionClient from './CollectionClient';
import { watches } from '@/data/watches';

// The count comes from the inventory at build time, never a fixed figure.
const AVAILABLE = watches.filter((w) => w.status === 'Available').length;
const TITLE = 'Relojes de lujo usados en Panamá | Panama Treasures';
const DESCRIPTION = `${AVAILABLE} relojes de lujo de segunda mano en Ciudad de Panamá: Rolex, Cartier, Omega, TAG Heuer, Tudor y más. Verificados por expertos, tienda física.`;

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
