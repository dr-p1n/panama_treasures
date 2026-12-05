import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import ServicesClient from './ServicesClient';
import { SERVICES_FAQ, faqPageSchema } from '@/data/page-faqs';

const TITLE = 'Buy & Sell Watches, Gold & Jewelry | Panama Treasures';
const DESCRIPTION = 'We buy gold, gems, jewelry and watches; we sell watches, jewelry and gems; and we buy and sell collectibles. Panama City store, free appraisal.';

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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageSchema('https://panamatreasures.com/services', SERVICES_FAQ)) }}
      />
      <ServicesClient />
    </>
  );
}
