import type { Metadata } from 'next';
import AboutClient from './AboutClient';

export const metadata: Metadata = {
  title: { absolute: 'Sobre Panama Treasures: tienda de coleccionistas en Panamá' },
  description: 'Panama Treasures es una tienda física de relojes de colección, oro y piedras preciosas en Ciudad de Panamá. Piezas verificadas y trato directo.',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'Sobre Panama Treasures: tienda de coleccionistas en Panamá',
    description: 'Panama Treasures es una tienda física de relojes de colección, oro y piedras preciosas en Ciudad de Panamá. Piezas verificadas y trato directo.',
    url: '/about',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sobre Panama Treasures: tienda de coleccionistas en Panamá',
    description: 'Panama Treasures es una tienda física de relojes de colección, oro y piedras preciosas en Ciudad de Panamá.',
  },
};

export default function Page() {
  return <AboutClient />;
}
