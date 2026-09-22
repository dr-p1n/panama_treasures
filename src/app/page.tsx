import type { Metadata } from 'next';
import HomeClient from './HomeClient';

// Title order is deliberate: offer + location first (what people search),
// company name last (what wins the click once they recognise it). 58 chars, so
// Google shows all of it. The brand names moved out — /watches/<brand> pages
// target "rolex panama city" and friends far better than the home page can.
const TITLE = 'Luxury Watches Panama City — Buy & Sell | Panama Treasures';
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
