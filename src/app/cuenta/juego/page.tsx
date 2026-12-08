import type { Metadata } from 'next';
import JuegoClient from './JuegoClient';

// Private like /cuenta: never indexed, not in the sitemap, disallowed in robots.
export const metadata: Metadata = {
  title: { absolute: 'Arcade — Panama Treasures' },
  robots: { index: false, follow: false, nocache: true },
};

export default function JuegoPage() {
  return <JuegoClient />;
}
