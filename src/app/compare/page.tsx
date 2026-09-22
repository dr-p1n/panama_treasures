import type { Metadata } from 'next';
import CompareClient from './CompareClient';
import { webPage } from '@/lib/schema';

const TITLE = 'Compare Watches — Panama Treasures';
const DESCRIPTION =
  'Compare up to four pre-owned luxury watches side by side: price, case size, movement, box and papers. Panama Treasures, Panama City.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/compare' },
  // The page's content is whatever is in the query string, so there is nothing
  // stable here for Google to index — and indexed permutations would be
  // duplicate content against the product pages.
  robots: { index: false, follow: true },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/compare',
    type: 'website',
  },
};

// Noindex, so no search engine will read this — but an assistant handed the URL
// directly still gets a straight answer about what the page is.
const pageSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/compare',
    name: TITLE,
    description: DESCRIPTION,
  }),
};

export default function ComparePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }}
      />
      <CompareClient />
    </>
  );
}
