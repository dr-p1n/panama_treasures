import type { Metadata } from 'next';
import PuntosClient from './PuntosClient';

// Private like /cuenta: never indexed, not in the sitemap, disallowed in robots.
export const metadata: Metadata = {
  title: { absolute: 'Sus puntos — Panama Treasures' },
  robots: { index: false, follow: false, nocache: true },
};

export default function PuntosPage() {
  return <PuntosClient />;
}
