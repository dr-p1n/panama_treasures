import type { Metadata } from 'next';
import CollectionClient from './CollectionClient';

export const metadata: Metadata = {
  title: { absolute: 'Luxury Watch Collection — Panama Treasures' },
  description: '74+ verified luxury watches: Rolex, Cartier, Omega, Patek Philippe & more. Buy in Panama City with international shipping.',
  alternates: { canonical: '/collection' },
  openGraph: {
    title: 'Luxury Watch Collection — Panama Treasures',
    description: '74+ verified luxury watches: Rolex, Cartier, Omega, Patek Philippe & more. Buy in Panama City with international shipping.',
    url: '/collection',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Luxury Watch Collection — Panama Treasures',
    description: '74+ verified luxury watches: Rolex, Cartier, Omega, Patek Philippe & more.',
  },
};

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Collection', item: 'https://panamatreasures.com/collection' },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <CollectionClient />
    </>
  );
}
