import type { Metadata } from 'next';
import PreciousMetalsClient from './PreciousMetalsClient';
import { webPage } from '@/lib/schema';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';
const TITLE = 'Sell Your Gold, Silver & Gemstones — Panama Treasures, Panama City';
const DESCRIPTION =
  'We buy gold, silver, precious metals, diamonds and gemstones in Panama City. Free expert valuation, fair offers, immediate payment. Visit our store.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/precious-metals' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/precious-metals',
    type: 'website',
    siteName: 'Panama Treasures',
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const serviceSchema = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Gold, Silver & Gemstone Buying',
  serviceType: 'Precious metals and gemstone purchasing',
  areaServed: { '@type': 'City', name: 'Panama City' },
  provider: { '@id': `${SITE_URL}/#organization` },
  description: DESCRIPTION,
  url: `${SITE_URL}/precious-metals`,
};

const BREADCRUMB_ID = `${SITE_URL}/precious-metals#breadcrumb`;

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
    { '@type': 'ListItem', position: 2, name: 'Precious Metals', item: `${SITE_URL}/precious-metals` },
  ],
};

const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/precious-metals',
    name: TITLE,
    description: DESCRIPTION,
    breadcrumbId: BREADCRUMB_ID,
  }),
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <PreciousMetalsClient />
    </>
  );
}
