import type { Metadata } from 'next';
import SellToUsClient from './SellToUsClient';
import { SELL_TO_US_FAQ, faqPageSchema } from '@/data/page-faqs';
import { webPage } from '@/lib/schema';

const TITLE = 'Venda su reloj de lujo en Panamá | Panama Treasures';
const DESCRIPTION = 'Compramos su Rolex, Cartier, Omega o Patek en Ciudad de Panamá. Valoración gratuita por expertos, oferta justa y pago inmediato.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/sell-to-us' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/sell-to-us',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

const BREADCRUMB_ID = 'https://panamatreasures.com/sell-to-us#breadcrumb';

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Sell To Us', item: 'https://panamatreasures.com/sell-to-us' },
  ],
};

const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/sell-to-us',
    name: TITLE,
    description: DESCRIPTION,
    breadcrumbId: BREADCRUMB_ID,
  }),
  // How selling actually works, step by step, is the HowTo the client emits.
  mainEntity: { '@id': 'https://panamatreasures.com/sell-to-us#howto' },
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageSchema('https://panamatreasures.com/sell-to-us', SELL_TO_US_FAQ)) }}
      />
      <SellToUsClient />
    </>
  );
}
