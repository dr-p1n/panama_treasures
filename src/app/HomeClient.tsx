'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';
import { getFeaturedWatches } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';
import {
  STOREFRONT_IMAGE,
  STORE_ID,
  brandEntity,
  imageObject,
  simpleImageObject,
  webPage,
} from '@/lib/schema';

function HomepageContent() {
  const { t, lang } = useLanguage();
  const featuredWatches = getFeaturedWatches();
  const homeWaHref = trackedWhatsAppHref({
    channel: 'home',
    message: t(
      'Hola, me interesa conocer más sobre sus artículos de lujo.',
      'Hello, I am interested in learning more about your luxury items.'
    ),
  });
  const heroRef = useRef<HTMLElement>(null);
  const [heroVisible, setHeroVisible] = useState(false);

  useEffect(() => {
    setHeroVisible(true);
  }, []);

  // Structured data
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
    image: imageObject(STOREFRONT_IMAGE, `${STORE_ID}-image`),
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
  };

  // The page entity itself: what this page is, what it is part of, what an
  // assistant should read out. Without it a crawler has to infer the page from
  // the markup; with it, the answer is stated.
  const homePageSchema = {
    '@context': 'https://schema.org',
    ...webPage({
      path: '/',
      name: 'Panama Treasures — luxury watches, gold and precious stones in Panama City',
      description:
        'Buy and sell pre-owned luxury watches, gold, fine jewelry and precious stones at Panama Treasures, Vía Belisario Porras, Panama City.',
      image: STOREFRONT_IMAGE,
      speakable: ['h1', '[data-speakable]'],
    }),
  };

  const featuredWatchesSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Panama Treasures — Featured Watches',
    description: 'Our most sought-after luxury timepieces currently available.',
    url: 'https://panamatreasures.com/',
    numberOfItems: featuredWatches.length,
    itemListElement: featuredWatches.map((w, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Product',
        name: `${w.brand} ${w.model} ${w.reference}`,
        brand: brandEntity(w.brand),
        sku: w.id,
        description: w.descriptionEn || `${w.brand} ${w.model} ref. ${w.reference}. Pre-owned luxury watch available at Panama Treasures, Panama City.`,
        image: simpleImageObject(w.images[0], `${w.brand} ${w.model} ${w.reference}`),
        offers: {
          '@type': 'Offer',
          price: w.priceUsd.toFixed(2),
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          url: `https://panamatreasures.com/product/${w.slug}`,
          seller: { '@id': 'https://panamatreasures.com/#organization' },
        },
        url: `https://panamatreasures.com/product/${w.slug}`,
      },
    })),
  };

  return (
    <>
      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jewelryStoreSchema) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homePageSchema) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(featuredWatchesSchema) }} />

      <div className="page-enter">
        <Header />

        {/* ═══════════════════════════════════════
             HERO — Cinematic full-bleed dark navy
             Template 2 structure + Template 1 typography
          ═══════════════════════════════════════ */}
        <section
          ref={heroRef}
          className="relative min-h-screen overflow-hidden bg-navy flex items-end">
          
          {/* Clean dark background — no image, luxury simplicity */}
          <div className="absolute inset-0 bg-navy" />

          {/* Subtle grid overlay */}
          <div className="grid-overlay-subtle" />

          {/* Hero content — bottom left */}
          <div className="relative z-10 max-w-7xl mx-auto px-6 pb-24 pt-40 w-full">
            <div className={`transition-all duration-1000 ${heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>
              {/* Main headline — what the shop is, in one line */}
              <h1
                className="font-display text-offwhite leading-[1.05] tracking-tight text-balance text-4xl md:text-6xl lg:text-7xl xl:text-[5.25rem] font-light mb-8 max-w-5xl"
                style={{ fontFamily: 'Syne, sans-serif' }}>
                {t(
                  'Bienvenidos a la bóveda de relojes de alta gama, joyas, piedras preciosas y oro.',
                  'Welcome to the vault of designer watches, jewelry, precious stones and gold.'
                )}
              </h1>

              {/* One subtext: what we do, where we are, and that this is us */}
              <p
                data-speakable
                className="text-offwhite/75 text-base md:text-lg lg:text-xl font-light tracking-wide max-w-3xl leading-relaxed mb-4"
                style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
                {t(
                  'Compramos y vendemos relojes de lujo · Compradores de oro · Compra y venta de piedras preciosas',
                  'We buy and sell luxury watches · Gold buyers · Gemstone buyers and sellers'
                )}
              </p>
              <p className="text-offwhite/50 text-xs md:text-sm tracking-wide-md uppercase mb-10 font-light">
                {t(
                  'Avenida Belisario Porras · Visto en línea — sitio oficial',
                  'Avenida Belisario Porras · As seen online — official site'
                )}
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-4">
                <Link href="/collection" className="btn-primary inline-block">
                  {t('Ver Colección', 'View Collection')}
                </Link>
                <a
                  href={homeWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-outline inline-block">
                  
                  {t('Consultar ahora', 'Inquire now')}
                </a>
              </div>
            </div>
          </div>

          {/* Scroll indicator */}
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 opacity-40">
            <div className="w-px h-12 bg-gradient-to-b from-gold to-transparent" />
          </div>
        </section>

        {/* ═══════════════════════════════════════
             TRUST BAR
          ═══════════════════════════════════════ */}
        <section className="bg-navy-mid border-y border-gold/10 py-6">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex flex-col md:flex-row items-center justify-center gap-8 md:gap-16">
              {[
              {
                icon:
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>,

                text: t('Piezas verificadas', 'Verified pieces')
              },
              {
                icon:
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4-4v-2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
                    </svg>,

                text: t('Compramos tus artículos', 'We buy your items')
              },
              {
                icon:
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                      <polyline points="9 22 9 12 15 12 15 22" />
                    </svg>,

                text: t('Tienda física en Panamá', 'Physical store in Panama')
              },
              ]?.

              map((item, i) =>
              <div key={i} className="flex items-center gap-3">
                  <span className="text-gold opacity-70">{item?.icon}</span>
                  <span className="text-offwhite/60 text-2xs tracking-wide uppercase">{item?.text}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════
             SERVICES TABLE — What we do
          ═══════════════════════════════════════ */}
        <section className="py-24 bg-navy px-6">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-16">
              <div className="flex items-center justify-center gap-4 mb-6">

                <p className="text-2xs text-gold tracking-ultra uppercase">
                  {t('Trade-in', 'Trade-In')}
                </p>

              </div>
              <h2 className="font-display text-4xl md:text-5xl text-offwhite leading-tight">
                {t('Compra y ', 'Buy & ')}
                {t('venta', 'Trade-In')}{' '}
                {t('en Ciudad de Panamá', 'in Panama City')}
              </h2>
              <p className="text-offwhite/60 text-sm md:text-base mt-5 max-w-2xl mx-auto leading-relaxed">
                {t(
                  'Compramos y vendemos relojes de lujo y piedras preciosas, y compramos oro, plata, joyería fina y monedas antiguas. Valoración gratuita por nuestros expertos en Ciudad de Panamá.',
                  'We buy and sell luxury watches and gemstones, and buy gold, silver, fine jewelry, and antique coins. Free expert valuation in Panama City.'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
              {/* Services table */}
              <div className="lg:col-span-3 bg-navy-mid border border-gold/10 overflow-hidden">
                {/* Table header */}
                <div className="grid grid-cols-3 border-b border-gold/10 px-6 py-4">
                  <span className="text-2xs text-offwhite/50 tracking-ultra uppercase">{t('Categoría', 'Category')}</span>
                  <span className="text-2xs text-gold tracking-ultra uppercase text-center">↑ {t('Compramos', 'We Buy')}</span>
                  <span className="text-2xs text-gold tracking-ultra uppercase text-center">↓ {t('Vendemos', 'We Sell')}</span>
                </div>
                {/* Table rows */}
                {[
                  { icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/60"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>, name: t('Plata', 'Silver') },
                  { icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/60"><rect x="2" y="10" width="20" height="8" rx="1" /><rect x="5" y="4" width="14" height="8" rx="1" /></svg>, name: t('Oro', 'Gold') },
                  { icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/60"><circle cx="12" cy="12" r="7" /><polyline points="12 9 12 12 13.5 13.5" /><path d="M16.51 17.35l-.35 3.83a2 2 0 01-2 1.82H9.83a2 2 0 01-2-1.82l-.35-3.83m.01-10.7l.35-3.83A2 2 0 019.83 1h4.35a2 2 0 012 1.82l.35 3.83" /></svg>, name: t('Relojes de lujo', 'Luxury Watches') },
                  { icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/60"><circle cx="12" cy="12" r="10" /><path d="M8 12h8M12 8v8" /><circle cx="12" cy="12" r="6" /></svg>, name: t('Monedas antiguas', 'Antique Coins') },
                ].map((item, i) => (
                  <div key={i} className="grid grid-cols-3 items-center px-6 py-5 border-b border-gold/5 last:border-b-0 hover:bg-white/5 transition-colors">
                    <div className="flex items-center gap-3">
                      {item.icon}
                      <span className="text-offwhite/80 text-sm">{item.name}</span>
                    </div>
                    <div className="text-center">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gold inline-block"><polyline points="20 6 9 17 4 12" /></svg>
                    </div>
                    <div className="text-center">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gold inline-block"><polyline points="20 6 9 17 4 12" /></svg>
                    </div>
                  </div>
                ))}
              </div>

              {/* Personalized Advisory CTA */}
              <div className="lg:col-span-2 bg-navy-mid border border-gold/10 p-8 flex flex-col justify-center">
                <div className="flex items-center gap-4 mb-6">

                  <p className="text-2xs text-gold tracking-ultra uppercase">
                    {t('Asesoría personalizada', 'Personalized Advisory')}
                  </p>
                </div>
                <h3 className="font-display text-3xl text-offwhite leading-tight mb-4">
                  {t('Agenda una sesión gratuita', 'Schedule a free session')}
                </h3>
                <p className="text-offwhite/50 text-sm leading-relaxed mb-8">
                  {t(
                    'Siéntese con nuestros expertos en el local. Le asesoramos en compra, venta y valoración de relojes, oro y piedras preciosas.',
                    'Sit down with our experts at the store. We advise on buying, selling and valuing watches, gold and gemstones.'
                  )}
                </p>
                <a
                  href={homeWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary inline-flex items-center justify-center gap-2"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  {t('Agendar sesión', 'Schedule a Session')}
                </a>
              </div>
            </div>
          </div>
        </section>


        {/* ═══════════════════════════════════════
             ABOUT PREVIEW — Split layout (Template 1 craftsmanship)
          ═══════════════════════════════════════ */}
        <section className="py-24 bg-navy-mid px-6">
          <div className="max-w-7xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
              {/* Image block */}
              <div className="relative">
                <div className="rounded-organic overflow-hidden aspect-[4/3]">
                  <AppImage
                    src="/images/store-front.jpg"
                    alt="Panama Treasures store front in Panama City"
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover" />

                  <div className="absolute inset-0 bg-gradient-to-t from-navy/30 to-transparent" />
                </div>
              </div>

              {/* Text block */}
              <div className="lg:pl-8">
                <div className="flex items-center gap-4 mb-6">

                  <p className="text-2xs text-gold tracking-ultra uppercase">
                    {t('Nuestra historia', 'Our story')}
                  </p>
                </div>
                <h2 className="font-display text-4xl md:text-5xl text-offwhite leading-tight mb-6">
                  {t('Un boutique de coleccionistas & ', 'A collectors\' boutique & ')}
                  <br />
                  <span>{t('guardianes de tesoros', 'treasure keepers')}</span>
                </h2>
                <p className="text-offwhite/60 leading-relaxed mb-6 text-sm">
                  {t(
                    'Panama Treasures fue fundada en febrero de 2024 como un boutique de coleccionistas y guardianes de tesoros en el corazón de la Ciudad de Panamá. Nos especializamos en metales preciosos, joyería fina, monedas antiguas y relojes de lujo — no somos fabricantes, somos curadores.',
                    'Panama Treasures was founded in February 2024 as a collectors\' boutique and treasure keepers in the heart of Panama City. We specialize in precious metals, fine jewelry, antique coins, and luxury watches — we are not manufacturers, we are curators.'
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════
             DARK CTA BANNER (Template 2 pattern)
          ═══════════════════════════════════════ */}
        <section className="px-6 py-12 bg-navy">
          <div className="max-w-7xl mx-auto">
            <div className="bg-navy rounded-none md:rounded-[40px] overflow-hidden relative min-h-[400px] flex items-center">
              {/* Content left */}
              <div className="relative z-10 p-10 md:p-16 max-w-xl">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
                  {t('¿Buscas algo específico?', 'Looking for something specific?')}
                </p>
                <h2 className="font-display text-4xl md:text-5xl lg:text-6xl text-offwhite leading-tight mb-8">
                  {t('Consulta con ', 'Speak with ')}
                  <br />
                  <span>{t('nuestros expertos', 'our experts')}</span>
                </h2>
                <p className="text-offwhite/50 text-sm leading-relaxed mb-8 max-w-sm">
                  {t(
                    'Visítanos en Ciudad de Panamá o contáctanos por WhatsApp. Responderemos lo antes posible.',
                    'Visit us in Panama City or contact us via WhatsApp. We will respond as soon as possible.'
                  )}
                </p>
                <div className="flex flex-wrap gap-4">
                  <a
                    href={homeWaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-3 bg-gold text-navy px-8 py-4 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-gold-light transition-colors">
                    
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.858L.057 23.985l6.304-1.65A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.032-1.385l-.36-.214-3.742.98 1-3.644-.235-.374A9.818 9.818 0 1112 21.818z" />
                    </svg>
                    WhatsApp
                  </a>
                  <Link href="/collection" className="inline-flex items-center gap-2 bg-white/10 text-offwhite border border-offwhite/20 px-8 py-4 text-2xs tracking-wide-lg uppercase font-medium hover:bg-white/20 transition-colors">
                    {t('Ver colección', 'View collection')}
                  </Link>
                </div>
              </div>

            </div>
          </div>
        </section>

        <Footer />
        <WhatsAppFloat />
        <CookieBanner />
      </div>
    </>);

}

export default function HomeClient() {
  return (
    <LanguageProvider>
      <HomepageContent />
    </LanguageProvider>);

}