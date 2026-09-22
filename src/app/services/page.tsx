import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import ServicesClient from './ServicesClient';

const TITLE = 'Watch Authentication, Consignment & Sourcing in Panama City — Panama Treasures';
const DESCRIPTION = 'Luxury watch authentication, consignment and piece-sourcing services in Panama City. Rolex, Cartier, Omega and more — verified by expert horologists.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/services' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/services',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

const BREADCRUMB_ID = 'https://panamatreasures.com/services#breadcrumb';

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Services', item: 'https://panamatreasures.com/services' },
  ],
};

const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/services',
    name: TITLE,
    description: DESCRIPTION,
    type: 'WebPage',
    breadcrumbId: BREADCRUMB_ID,
  }),
  // The three services themselves are the OfferCatalog emitted by the client
  // component; this is the link between the page and what is on it.
  mainEntity: { '@id': 'https://panamatreasures.com/services#catalog' },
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
      <ServicesClient />
    </>
  );
}
