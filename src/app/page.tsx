import type { Metadata } from 'next';
import HomeClient from './HomeClient';

const TITLE = 'Luxury Watches Panama City — Rolex, Cartier, Omega | Panama Treasures';
const DESCRIPTION = 'Pre-owned luxury watches in Panama City: Rolex, Cartier, Omega, Longines, TAG Heuer & more. Buy, sell, consign. Verified pieces, physical store.';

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
