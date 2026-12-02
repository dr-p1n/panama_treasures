import type { Metadata } from 'next';
import BajaClient from './BajaClient';

// The page a VIP e-mail links to for opting out. Private like /vip: never indexed, not in the sitemap, disallowed in robots (/vip prefix).
export const metadata: Metadata = {
  title: { absolute: 'E-mail — Panama Treasures' },
  description: 'Manage VIP e-mail from Panama Treasures.',
  robots: { index: false, follow: false, nocache: true },
};

export default function BajaPage() {
  return <BajaClient />;
}
