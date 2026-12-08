import type { Metadata } from 'next';
import ListasClient from './ListasClient';

// Private like /cuenta: never indexed, not in the sitemap, disallowed in robots.
export const metadata: Metadata = {
  title: { absolute: 'Mis listas de deseos — Panama Treasures' },
  robots: { index: false, follow: false, nocache: true },
};

export default function ListasPage() {
  return <ListasClient />;
}
