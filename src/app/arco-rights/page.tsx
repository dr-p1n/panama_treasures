import type { Metadata } from 'next';
import ArcoRightsClient from './ArcoRightsClient';

export const metadata: Metadata = {
  title: { absolute: 'ARCO Rights — Panama Treasures' },
  description: 'Exercise your ARCO rights (Access, Rectification, Cancellation, Opposition) under Panama Law 81 of 2019.',
  alternates: { canonical: '/arco-rights' },
  openGraph: {
    title: 'ARCO Rights — Panama Treasures',
    description: 'Exercise your ARCO rights (Access, Rectification, Cancellation, Opposition) under Panama Law 81 of 2019.',
    url: '/arco-rights',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ARCO Rights — Panama Treasures',
    description: 'Exercise your ARCO rights under Panama Law 81 of 2019.',
  },
};

export default function Page() {
  return <ArcoRightsClient />;
}
