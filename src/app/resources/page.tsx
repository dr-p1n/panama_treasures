import type { Metadata } from 'next';
import ResourcesClient from './ResourcesClient';

export const metadata: Metadata = {
  title: { absolute: 'Resources — Care, Authentication & Buyer Guides — Panama Treasures' },
  description: 'Care guides, authentication tips, and buyer resources for luxury watches, gold, and silver from Panama Treasures.',
  alternates: { canonical: '/resources' },
  openGraph: {
    title: 'Resources — Care, Authentication & Buyer Guides',
    description: 'Care guides, authentication tips, and buyer resources for luxury watches, gold, and silver from Panama Treasures.',
    url: '/resources',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Resources — Panama Treasures',
    description: 'Care guides, authentication tips, and buyer resources for luxury watches, gold, and silver.',
  },
};

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Resources', item: 'https://panamatreasures.com/resources' },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <ResourcesClient />
    </>
  );
}
