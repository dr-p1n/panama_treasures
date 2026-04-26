import type { Metadata } from 'next';
import ServicesClient from './ServicesClient';

export const metadata: Metadata = {
  title: { absolute: 'Services — Verification, Consignment, Sourcing — Panama Treasures' },
  description: 'Watch verification, consignment, piece sourcing & valuation services. Panama Treasures, Panama City.',
  alternates: { canonical: '/services' },
  openGraph: {
    title: 'Services — Verification, Consignment, Sourcing',
    description: 'Watch verification, consignment, piece sourcing & valuation services. Panama Treasures, Panama City.',
    url: '/services',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Services — Panama Treasures',
    description: 'Watch verification, consignment, piece sourcing & valuation services.',
  },
};

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Services', item: 'https://panamatreasures.com/services' },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <ServicesClient />
    </>
  );
}
