import type { Metadata } from 'next';
import SellToUsClient from './SellToUsClient';

export const metadata: Metadata = {
  title: { absolute: 'Sell Your Gold, Silver & Watches — Panama Treasures' },
  description: 'Get a fair valuation for your gold, silver, jewelry, antique coins or luxury watches. Free consultation in Panama City.',
  alternates: { canonical: '/sell-to-us' },
  openGraph: {
    title: 'Sell Your Gold, Silver & Watches — Panama Treasures',
    description: 'Get a fair valuation for your gold, silver, jewelry, antique coins or luxury watches. Free consultation in Panama City.',
    url: '/sell-to-us',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sell Your Gold, Silver & Watches — Panama Treasures',
    description: 'Get a fair valuation for your gold, silver, jewelry, antique coins or luxury watches.',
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
