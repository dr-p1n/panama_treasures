import type { Metadata } from 'next';
import CompareClient from './CompareClient';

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

export default function ComparePage() {
  return <CompareClient />;
}
