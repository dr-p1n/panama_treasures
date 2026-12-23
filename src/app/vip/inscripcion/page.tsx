import type { Metadata } from 'next';
import InscripcionClient from './InscripcionClient';

// The page behind the shop's link and QR. Not indexed, not in the sitemap, disallowed in robots (/vip prefix).
export const metadata: Metadata = {
  title: { absolute: 'Hunters — Panama Treasures' },
  description: 'Become a Panama Treasures Hunter.',
  robots: { index: false, follow: false, nocache: true },
};

export default function InscripcionPage() {
  return <InscripcionClient />;
}
