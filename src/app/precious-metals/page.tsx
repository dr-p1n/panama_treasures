import type { Metadata } from 'next';
import PreciousMetalsClient from './PreciousMetalsClient';
import { webPage } from '@/lib/schema';
import { WHAT_WE_BUY, BUY_STEPS, DESIGNER_JEWELRY } from '@/data/precious-metals';
import { GOLD_FAQ_NEW, GOLD_FAQ_SELL } from '@/data/compro-oro';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';
const TITLE = 'Sell Gold & Silver in Panama City | Panama Treasures';
const DESCRIPTION =
  'We buy gold, silver, precious metals, diamonds and gemstones in Panama City. Free expert valuation, fair offers, immediate payment. Visit our store.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: {
    canonical: '/precious-metals',
    languages: { en: '/precious-metals', es: '/compro-oro-panama', 'x-default': '/precious-metals' },
  },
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

// What the counter actually buys, and the four steps it takes — the page's
// own content, addressable as data.
const catalogSchema = {
  '@context': 'https://schema.org',
  '@type': 'OfferCatalog',
  '@id': `${SITE_URL}/precious-metals#catalog`,
  name: 'What Panama Treasures buys',
  url: `${SITE_URL}/precious-metals`,
  provider: { '@id': `${SITE_URL}/#organization` },
  // The designer-jewelry premium is rendered as its own band on the page, so it
  // belongs in the catalog too — same words, last position.
  itemListElement: [...WHAT_WE_BUY, DESIGNER_JEWELRY].map((category, index) => ({
    '@type': 'Offer',
    position: index + 1,
    itemOffered: {
      '@type': 'Service',
      name: category.titleEn,
      description: category.descEn,
      serviceType: 'Precious metals and gemstone purchasing',
      provider: { '@id': `${SITE_URL}/#organization` },
      areaServed: { '@type': 'City', name: 'Panama City' },
    },
  })),
};

const howToSchema = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  '@id': `${SITE_URL}/precious-metals#howto`,
  name: 'How to sell gold, silver or gemstones at Panama Treasures',
  description: DESCRIPTION,
  totalTime: 'PT1H',
  estimatedCost: { '@type': 'MonetaryAmount', currency: 'USD', value: '0' },
  step: BUY_STEPS.map((step, index) => ({
    '@type': 'HowToStep',
    position: index + 1,
    name: step.titleEn,
    text: step.descEn,
    url: `${SITE_URL}/precious-metals#step-${index + 1}`,
  })),
};

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${SITE_URL}/precious-metals#faq`,
  inLanguage: 'en',
  mainEntity: [...GOLD_FAQ_NEW, ...GOLD_FAQ_SELL].map((item) => ({
    '@type': 'Question',
    name: item.qEn,
    acceptedAnswer: { '@type': 'Answer', text: item.aEn },
  })),
};

const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/precious-metals',
    name: TITLE,
    description: DESCRIPTION,
    breadcrumbId: BREADCRUMB_ID,
  }),
  mainEntity: { '@id': `${SITE_URL}/precious-metals#catalog` },
  hasPart: [
    { '@id': `${SITE_URL}/precious-metals#catalog` },
    { '@id': `${SITE_URL}/precious-metals#howto` },
    { '@id': `${SITE_URL}/precious-metals#faq` },
  ],
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(catalogSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <PreciousMetalsClient />
    </>
  );
}
