import type { Metadata } from 'next';
import AboutClient from './AboutClient';

export const metadata: Metadata = {
  title: { absolute: 'About Panama Treasures — Collectors\' Boutique' },
  description: 'A collectors\' boutique and treasure keepers in Panama City. Verified pieces, physical store, international shipping.',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'About Panama Treasures — Collectors\' Boutique',
    description: 'A collectors\' boutique and treasure keepers in Panama City. Verified pieces, physical store, international shipping.',
    url: '/about',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About Panama Treasures — Collectors\' Boutique',
    description: 'A collectors\' boutique and treasure keepers in Panama City.',
  },
};

export default function Page() {
  return <AboutClient />;
}
