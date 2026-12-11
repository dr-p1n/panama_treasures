import type { Metadata } from 'next';
import ResourcesClient from './ResourcesClient';

export const metadata: Metadata = {
  title: { absolute: 'Guías de relojes y metales preciosos | Panama Treasures' },
  description: 'Guías para comprar, cuidar y autenticar relojes de lujo, oro y plata, de la tienda física de Panama Treasures en Ciudad de Panamá.',
  alternates: { canonical: '/resources' },
  openGraph: {
    title: 'Guías de relojes y metales preciosos | Panama Treasures',
    description: 'Guías para comprar, cuidar y autenticar relojes de lujo, oro y plata, de la tienda física de Panama Treasures en Ciudad de Panamá.',
    url: '/resources',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Guías de relojes y metales preciosos | Panama Treasures',
    description: 'Guías para comprar, cuidar y autenticar relojes de lujo, oro y plata, de la tienda física de Panama Treasures en Ciudad de Panamá.',
  },
};

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
    { '@type': 'ListItem', position: 2, name: 'Resources', item: 'https://panamatreasures.com/resources' },
  ],
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <ResourcesClient />
    </>
  );
}
