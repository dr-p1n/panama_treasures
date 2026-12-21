import type { Metadata } from 'next';
import ListaClient from './ListaClient';

// A wishlist is shared by link to a few people: never indexed, not in the sitemap, disallowed in robots. The slug is read in the browser (?c=<slug>).
export const metadata: Metadata = {
  title: { absolute: 'Lista de deseos — Panama Treasures' },
  robots: { index: false, follow: false, nocache: true },
};

export default function ListaPage() {
  return <ListaClient />;
}
