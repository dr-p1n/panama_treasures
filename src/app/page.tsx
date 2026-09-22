import type { Metadata } from 'next';
import HomeClient from './HomeClient';

// Both languages, offer first. Google shows about 60 characters of this, so
// the four categories and the city sit in front where they will be read; the
// Spanish half and the company name run past the cut but are still indexed and
// still matched. Brand names stay out — /watches/<brand> pages target "rolex
// panama city" and friends far better than the home page can.
const TITLE =
  'Buy & Sell Gold, Watches, Gems & Jewelry, Panama City · Compra y Venta — Panama Treasures';
// The street address leads the description so the shop reads as a real place in
// Panama City. Kept to 138 chars so nothing is truncated, and worded exactly
// as the PostalAddress in the JewelryStore schema — inconsistent NAP is the
// classic way to weaken a local listing.
const DESCRIPTION =
  'Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, C. Belén, Panamá. Compra y venta de relojes de alta gama, joyas, prendas y oro.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function Page() {
  return <HomeClient />;
}
