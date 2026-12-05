import type { Metadata } from 'next';
import CompraOroClient from './CompraOroClient';
import { webPage } from '@/lib/schema';
import { WHAT_WE_BUY, BUY_STEPS, DESIGNER_JEWELRY } from '@/data/precious-metals';
import { COMPRO_ORO_FAQ } from '@/data/compro-oro';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';
const PATH = '/compro-oro-panama';
const TITLE = 'Vender oro en Panamá: valoración gratis | Panama Treasures';
const DESCRIPTION =
  'Vende tu oro, plata y piedras preciosas en Ciudad de Panamá. Valoración gratis, oferta sin compromiso y pago inmediato. Compra de oro en San Francisco.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: {
    canonical: PATH,
    languages: { es: PATH, en: '/precious-metals', 'x-default': '/precious-metals' },
  },
  openGraph: { title: TITLE, description: DESCRIPTION, url: PATH, type: 'website', siteName: 'Panama Treasures', locale: 'es_PA' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const BREADCRUMB_ID = `${SITE_URL}${PATH}#breadcrumb`;

const serviceSchema = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Compra de oro, plata y piedras preciosas',
  serviceType: 'Compra de oro y metales preciosos',
  areaServed: { '@type': 'City', name: 'Ciudad de Panamá' },
  provider: { '@id': `${SITE_URL}/#organization` },
  description: DESCRIPTION,
  inLanguage: 'es',
  url: `${SITE_URL}${PATH}`,
};

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE_URL}/` },
    { '@type': 'ListItem', position: 2, name: 'Vender oro en Panamá', item: `${SITE_URL}${PATH}` },
  ],
};

const catalogSchema = {
  '@context': 'https://schema.org',
  '@type': 'OfferCatalog',
  '@id': `${SITE_URL}${PATH}#catalog`,
  name: 'Qué compra Panama Treasures',
  url: `${SITE_URL}${PATH}`,
  inLanguage: 'es',
  provider: { '@id': `${SITE_URL}/#organization` },
  itemListElement: [...WHAT_WE_BUY, DESIGNER_JEWELRY].map((category, index) => ({
    '@type': 'Offer',
    position: index + 1,
    itemOffered: {
      '@type': 'Service',
      name: category.titleEs,
      description: category.descEs,
      serviceType: 'Compra de oro y metales preciosos',
      provider: { '@id': `${SITE_URL}/#organization` },
      areaServed: { '@type': 'City', name: 'Ciudad de Panamá' },
    },
  })),
};

const howToSchema = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  '@id': `${SITE_URL}${PATH}#howto`,
  name: 'Cómo vender tu oro en Panama Treasures',
  description: DESCRIPTION,
  inLanguage: 'es',
  totalTime: 'PT1H',
  estimatedCost: { '@type': 'MonetaryAmount', currency: 'USD', value: '0' },
  step: BUY_STEPS.map((step, index) => ({
    '@type': 'HowToStep',
    position: index + 1,
    name: step.titleEs,
    text: step.descEs,
    url: `${SITE_URL}${PATH}#paso-${index + 1}`,
  })),
};

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${SITE_URL}${PATH}#faq`,
  inLanguage: 'es',
  mainEntity: COMPRO_ORO_FAQ.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a },
  })),
};

const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({ path: PATH, name: TITLE, description: DESCRIPTION, breadcrumbId: BREADCRUMB_ID }),
  inLanguage: 'es',
  mainEntity: { '@id': `${SITE_URL}${PATH}#catalog` },
  hasPart: [{ '@id': `${SITE_URL}${PATH}#catalog` }, { '@id': `${SITE_URL}${PATH}#howto` }, { '@id': `${SITE_URL}${PATH}#faq` }],
};

export default function Page() {
  return (
    <>
      {[serviceSchema, breadcrumbSchema, pageSchema, catalogSchema, howToSchema, faqSchema].map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <CompraOroClient />
    </>
  );
}
