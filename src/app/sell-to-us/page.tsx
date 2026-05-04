import type { Metadata } from 'next';
import SellToUsClient from './SellToUsClient';

const TITLE = 'Sell Your Rolex, Cartier or Omega in Panama City — Panama Treasures';
const DESCRIPTION = 'Sell your luxury watch, gold or jewelry in Panama City. Free expert valuation, fair offers, fast payment. Rolex, Cartier, Omega, Patek and more.';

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

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Sell To Us', item: 'https://panamatreasures.com/sell-to-us' },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <SellToUsClient />
    </>
  );
}
