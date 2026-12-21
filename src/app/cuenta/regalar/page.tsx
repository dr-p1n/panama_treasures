import type { Metadata } from 'next';
import RegalarClient from './RegalarClient';

// Private like /cuenta: never indexed, not in the sitemap, disallowed in robots.
export const metadata: Metadata = {
  title: { absolute: 'Regale un lingote — Panama Treasures' },
  robots: { index: false, follow: false, nocache: true },
};

export default function RegalarPage() {
  return <RegalarClient />;
}
