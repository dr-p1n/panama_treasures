import type { Metadata } from 'next';
import BilleteraClient from './BilleteraClient';

// Private like /cuenta: never indexed, not in the sitemap, disallowed in robots.
export const metadata: Metadata = {
  title: { absolute: 'Mi Bóveda — Panama Treasures' },
  robots: { index: false, follow: false, nocache: true },
};

export default function BilleteraPage() {
  return <BilleteraClient />;
}
