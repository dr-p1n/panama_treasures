import type { Metadata } from 'next';
import HomeClient from './HomeClient';

// Spanish first (the shop's main language), 60 characters or fewer so Google shows
// it whole. Brand names stay out: /watches/<brand> pages target them far better
// than the home page can. The street address lives in the JewelryStore schema and
// the footer, so the meta description is free to sell the offer.
const TITLE = 'Panama Treasures | Relojes de lujo, oro y joyas en Panamá';
const DESCRIPTION =
  'Compra y venta de relojes de lujo usados, oro y joyas en Ciudad de Panamá. Valoración gratuita, piezas verificadas y tienda física en San Francisco.';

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
