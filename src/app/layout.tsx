import React from 'react';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import '../styles/tailwind.css';

// Self-hosted (npm @fontsource, OFL, latin subset). next/font/google downloads the fonts from Google at build time and
// crashes ("Cannot read properties of null (reading '1')") when Google answers with font URLs that have no file
// extension, which depends on where the build runs: it broke the Cloudflare preview builds at random.
// next/font needs these as literals (no helper function), hence the long lists.
const nunito = localFont({
  src: [
    { path: '../../node_modules/@fontsource/nunito/files/nunito-latin-300-normal.woff2', weight: '300', style: 'normal' },
    { path: '../../node_modules/@fontsource/nunito/files/nunito-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../node_modules/@fontsource/nunito/files/nunito-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../../node_modules/@fontsource/nunito/files/nunito-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../../node_modules/@fontsource/nunito/files/nunito-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-nunito',
  adjustFontFallback: 'Arial',
});
const roboto = localFont({
  src: [
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-300-normal.woff2', weight: '300', style: 'normal' },
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../../node_modules/@fontsource/roboto/files/roboto-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-roboto',
  adjustFontFallback: 'Arial',
});
import {
  CONTACT_POINTS,
  STORE_ID,
  STOREFRONT_IMAGE,
  STREET_IMAGE,
  imageObject,
  siteNavigationSchema,
} from '@/lib/schema';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com'),
  title: {
    default: 'Panama Treasures — Buy & Sell Luxury Watches · Gold Buyers',
    template: '%s — Panama Treasures',
  },
  description: 'We buy and sell luxury watches and gemstones, and buy gold, silver, precious metals, fine jewelry and antique coins. Panama Treasures, Panama City.',
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  verification: {
    google: 'jlTmPBZhf8SViwG8QRwmwNHIV471DYAMvfBTO187oSI',
  },
  openGraph: {
    type: 'website',
    siteName: 'Panama Treasures',
    locale: 'es_PA',
    images: [{ url: '/og-default.jpg', width: 1200, height: 630, alt: 'Panama Treasures' }],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/og-default.jpg'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', type: 'image/x-icon' },
      { url: '/icon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

const websiteSchema = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': 'https://panamatreasures.com/#website',
  name: 'Panama Treasures',
  url: 'https://panamatreasures.com',
  description: 'Buy and sell luxury watches and gemstones; buy gold, silver, fine jewelry and antique coins in Panama City.',
  inLanguage: ['es', 'en'],
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: 'https://panamatreasures.com/collection?brand={search_term_string}',
    },
    'query-input': 'required name=search_term_string',
  },
};

const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': 'https://panamatreasures.com/#organization',
  name: 'Panama Treasures',
  url: 'https://panamatreasures.com',
  logo: {
    '@type': 'ImageObject',
    url: 'https://panamatreasures.com/icon-512.png',
    width: 512,
    height: 512,
  },
  image: 'https://panamatreasures.com/icon-512.png',
  foundingDate: '2024-02',
  telephone: '+507-6731-3004',
  email: 'info@panamatreasures.com',
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Al lado de Repostería Aida, Casa.97, Vía Belisario Porras, Frente a, C. Belén',
    addressLocality: 'Panamá',
    addressRegion: 'Provincia de Panamá',
    addressCountry: 'PA',
  },
  sameAs: ['https://instagram.com/panama.treasures'],
  contactPoint: CONTACT_POINTS,
  areaServed: [
    { '@type': 'Country', name: 'Panama' },
    { '@type': 'Country', name: 'United States' },
    { '@type': 'Country', name: 'Canada' },
    { '@type': 'Country', name: 'Mexico' },
  ],
  knowsLanguage: ['es', 'en'],
  slogan: 'Compra y venta de relojes de alta gama, joyas, piedras preciosas y oro.',
  availableLanguage: [
    { '@type': 'Language', name: 'Spanish' },
    { '@type': 'Language', name: 'English' },
  ],
};

// The shop itself — address, hours, geo, what it buys and sells.
//
// Emitted on every page, not only the home page: every page entity points at
// this node with `about: { '@id': …#jewelrystore' }`, and an @id that resolves
// to nothing on 107 of 108 pages is a dangling reference, which is exactly what
// a crawler landing on a product page used to find.
const jewelryStoreSchema = {
  '@context': 'https://schema.org',
  '@type': 'JewelryStore',
  '@id': 'https://panamatreasures.com/#jewelrystore',
  name: 'Panama Treasures',
  description: 'We buy and sell luxury watches and gemstones, and buy gold, silver, precious metals, fine jewelry and antique coins in Panama City.',
  url: 'https://panamatreasures.com',
  foundingDate: '2024-02',
  telephone: '+507-6731-3004',
  email: 'info@panamatreasures.com',
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Al lado de Repostería Aida, Casa.97, Vía Belisario Porras, Frente a, C. Belén',
    addressLocality: 'Panamá',
    addressRegion: 'Provincia de Panamá',
    addressCountry: 'PA',
  },
  geo: {
    '@type': 'GeoCoordinates',
    // Vía Porras at Calle Belén, San Francisco. Approximate to ~100m: good
    // enough to place the shop in the right district, worth replacing with
    // the exact pin from Google Maps when someone is standing in the door.
    latitude: 8.985,
    longitude: -79.508,
  },
  hasMap: 'https://maps.google.com/maps?q=8.985,-79.508&z=17',
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      opens: '10:00',
      closes: '17:00',
    },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Saturday'],
      opens: '10:00',
      closes: '15:00',
    },
  ],
  priceRange: '$$$',
  paymentAccepted: ['Credit Card', 'Debit Card'],
  currenciesAccepted: 'USD',
  image: [imageObject(STOREFRONT_IMAGE, `${STORE_ID}-image`), imageObject(STREET_IMAGE)],
  sameAs: ['https://instagram.com/panama.treasures'],
  availableLanguage: [
    { '@type': 'Language', name: 'English' },
    { '@type': 'Language', name: 'Spanish' },
  ],
  makesOffer: [
    { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Pre-owned luxury watches' } },
    { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Gold and precious metals' } },
    { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Fine jewelry' } },
    { '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Antique coins' } },
  ],
  knowsAbout: [
    'Luxury watches', 'Rolex', 'Cartier', 'Omega', 'TAG Heuer', 'Longines', 'Tudor',
    'Precious metals', 'Gold', 'Silver', 'Fine jewelry', 'Antique coins', 'Watch authentication',
  ],
};;

// Emitted on every page: the shape of the site, stated rather than inferred
// from crawling the header.
const navigationSchema = siteNavigationSchema();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${nunito.variable} ${roboto.variable}`}>
      <body>
        {/* One fetch for the whole inventory, discoverable without crawling. */}
        <link rel="alternate" type="application/ld+json" href="/catalog.json" title="Panama Treasures — available inventory" />
        <link rel="alternate" type="text/plain" href="/llms.txt" title="Panama Treasures — site index for language models" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jewelryStoreSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(navigationSchema) }}
        />
        {children}
      </body>
    </html>
  );
}