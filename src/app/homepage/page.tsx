'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import AppImage from '@/components/ui/AppImage';
import { watches, getFeaturedWatches, formatPrice } from '@/data/watches';

function HomepageContent() {
  const { t, lang } = useLanguage();
  const featuredWatches = getFeaturedWatches();
  const heroRef = useRef<HTMLElement>(null);
  const [heroVisible, setHeroVisible] = useState(false);

  useEffect(() => {
    setHeroVisible(true);
  }, []);

  // Structured data
  const jewelryStoreSchema = {
    '@context': 'https://schema.org',
    '@type': 'JewelryStore',
    name: 'Panama Treasures',
    description: 'We buy and sell gold, silver, precious metals, fine jewelry, luxury watches, and collectors\' items in Panama City.',
    url: 'https://panamatreasures.com',
    telephone: '+507-6731-3004',
    email: 'info@panamatreasures.com',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Al lado de Repostería Aida, Casa.97, Vía Belisario Porras, Frente a, C. Belén',
      addressLocality: 'Panamá',
      addressRegion: 'Provincia de Panamá',
      addressCountry: 'PA',
    },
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
    image: 'https://panamatreasures.com/storefront.jpg',
    sameAs: ['https://instagram.com/panama.treasures'],
    availableLanguage: [
      { '@type': 'Language', name: 'English' },
      { '@type': 'Language', name: 'Spanish' },
    ],
  };

  return (
    <>
      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jewelryStoreSchema) }} />
      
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

          {/* Floating info card — top right (Template 2 pattern) */}
          <div className={`absolute top-32 right-8 hidden lg:block transition-all duration-1000 delay-700 ${heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
            <div className="bg-navy-mid/90 backdrop-blur-md border border-gold/20 p-6 w-64">
              <p className="text-2xs text-gold tracking-ultra uppercase mb-4">
                {t('Disponible ahora', 'Available now')}
              </p>
              <div className="space-y-4">
                {watches?.slice(0, 2)?.map((w) =>
                <Link
                  key={w?.id}
                  href={`/product-detail?slug=${w?.slug}`}
                  className="flex items-center gap-3 group">
                  
                    <div className="w-10 h-10 overflow-hidden flex-shrink-0 bg-navy-light">
                      <AppImage
                      src={w?.images?.[0]}
                      alt={`${w?.brand} ${w?.model}`}
                      width={40}
                      height={40}
                      className="object-cover w-full h-full group-hover:scale-110 transition-transform duration-500" />
                    
                    </div>
                    <div>
                      <p className="text-offwhite text-xs font-medium leading-tight group-hover:text-gold transition-colors">
                        {w?.brand} {w?.model}
                      </p>
                      <p className="text-gold/70 text-2xs">{formatPrice(w?.priceUsd)}</p>
                    </div>
                  </Link>
                )}
              </div>
              <div className="mt-5 pt-4 border-t border-gold/10">
                <Link
                  href="/collection"
                  className="text-2xs text-gold/70 tracking-wide uppercase hover:text-gold transition-colors flex items-center gap-2">
                  
                  {t('Ver colección completa', 'View full collection')}
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M2 6h8M6 2l4 4-4 4" stroke="currentColor" strokeWidth="1.2" />
                  </svg>
                </Link>
              </div>
            </div>
          </div>

          {/* Hero content — bottom left */}
          <div className="relative z-10 max-w-7xl mx-auto px-6 pb-24 pt-40 w-full">
            <div className={`transition-all duration-1000 ${heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>
              {/* Eyebrow */}
              <div className="flex items-center gap-4 mb-8">
                <div className="gold-line" />
                <p className="text-2xs text-gold tracking-ultra uppercase">
                  {t('Ciudad de Panamá · Est. 2026', 'Panama City · Est. 2026')}
                </p>
              </div>

              {/* Main headline — Massive typography (Template 1 pattern) */}
              <h1 className="font-display text-offwhite leading-none mb-6" style={{ fontFamily: 'Cormorant Garamond, serif' }}>
                <span className="block text-5xl md:text-7xl lg:text-[7rem] xl:text-[8.5rem] font-light tracking-tight">
                  {t('Compramos y vendemos', 'We buy & sell')}
                </span>
                <span className="block text-5xl md:text-7xl lg:text-[7rem] xl:text-[8.5rem] font-light tracking-tight text-gold-gradient italic">
                  {t('oro y plata', 'gold & silver')}
                </span>
                <span className="block text-4xl md:text-5xl lg:text-[4.5rem] xl:text-[5.5rem] font-light tracking-tight mt-4">
                  {t('vendemos relojes de lujo internacionalmente', 'we sell luxury watches internationally')}
                </span>
              </h1>

              {/* Subheadline */}
              <p className="text-offwhite/60 text-sm md:text-base max-w-lg leading-relaxed mb-10 font-light">
                {t(
                  'Oro, plata, metales preciosos, joyería fina y monedas antiguas. Visítanos en nuestra tienda en Ciudad de Panamá.',
                  'Gold, silver, precious metals, fine jewelry, and antique coins. Visit our store in Panama City.'
                )}
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-4">
                <Link href="/collection" className="btn-primary inline-block">
                  {t('Ver Colección', 'View Collection')}
                </Link>
                <a
                  href="https://wa.me/50767313004"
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
              {
                icon:
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M2 12h20M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20" />
                    </svg>,

                text: t('Envío internacional seguro', 'Secure international shipping')
              }]?.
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
                <div className="gold-line" />
                <p className="text-2xs text-gold tracking-ultra uppercase">
                  {t('Lo que hacemos', 'What we do')}
                </p>
                <div className="gold-line" style={{ background: 'linear-gradient(to left, var(--gold), transparent)' }} />
              </div>
              <h2 className="font-display text-4xl md:text-5xl text-offwhite leading-tight">
                {t('Nuestros', 'Our')}{' '}
                <span className="italic text-gold-gradient">{t('Servicios', 'Services')}</span>
              </h2>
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
                  <div className="gold-line" />
                  <p className="text-2xs text-gold tracking-ultra uppercase">
                    {t('Asesoría personalizada', 'Personalized Advisory')}
                  </p>
                </div>
                <h3 className="font-display text-3xl text-offwhite leading-tight mb-4">
                  {t('¿Listo para', 'Ready to')}{' '}
                  <span className="italic text-gold-gradient">{t('empezar?', 'get started?')}</span>
                </h3>
                <p className="text-offwhite/50 text-sm leading-relaxed mb-8">
                  {t(
                    'Programe una consulta gratuita con nuestros expertos. Le asesoramos en compra, venta y valoración.',
                    'Schedule a free consultation with our experts. We advise you on buying, selling, and valuation.'
                  )}
                </p>
                <a
                  href="https://wa.me/50767313004"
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
                  {t('Reservar consulta', 'Book a Consultation')}
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════
             FEATURED PIECES — Bento asymmetric grid
          ═══════════════════════════════════════ */}
        <section className="py-24 bg-navy px-6">
          <div className="max-w-7xl mx-auto">
            {/* Section header */}
            <div className="flex flex-col md:flex-row justify-between items-end mb-16 gap-6">
              <div>
                <div className="flex items-center gap-4 mb-4">
                  <div className="gold-line" />
                  <p className="text-2xs text-gold tracking-ultra uppercase">
                    {t('Selección actual', 'Current selection')}
                  </p>
                </div>
                <h2 className="font-display text-4xl md:text-5xl lg:text-6xl text-offwhite leading-tight">
                  {t('Piezas', 'Featured')}
                  <span className="italic text-gold-gradient"> {t('destacadas', 'pieces')}</span>
                </h2>
              </div>
              <Link
                href="/collection"
                className="text-2xs text-offwhite tracking-wide-lg uppercase border-b border-gold/10 pb-1 hover:border-gold hover:text-gold transition-all flex items-center gap-2">
                
                {t('Ver toda la colección', 'View full collection')}
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <path d="M2 7h10M7 2l5 5-5 5" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </Link>
            </div>

            {/* Asymmetric bento grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              {/* Large featured card */}
              {featuredWatches?.[0] &&
              <div className="md:col-span-7">
                  <div className="watch-card group h-full">
                    <Link href={`/product-detail?slug=${featuredWatches?.[0]?.slug}`} className="block">
                      <div className="card-image relative overflow-hidden" style={{ aspectRatio: '4/3' }}>
                        <AppImage
                        src={featuredWatches?.[0]?.images?.[0]}
                        alt={`${featuredWatches?.[0]?.brand} ${featuredWatches?.[0]?.model} ${featuredWatches?.[0]?.reference}`}
                        fill
                        priority
                        sizes="(max-width: 768px) 100vw, 58vw"
                        className="object-cover" />
                      
                        {featuredWatches?.[0]?.condition && (
                          <span className={`absolute top-4 left-4 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${
                        featuredWatches?.[0]?.condition === 'Mint' ? 'badge-mint' :
                        featuredWatches?.[0]?.condition === 'Excellent' ? 'badge-excellent' : 'badge-good'}`
                        }>
                            {featuredWatches?.[0]?.condition === 'Mint' ? t('Mint', 'Mint') :
                          featuredWatches?.[0]?.condition === 'Excellent' ? t('Excelente', 'Excellent') : t('Bueno', 'Good')}
                          </span>
                        )}
                        {featuredWatches?.[0]?.hasBox && featuredWatches?.[0]?.hasPapers && (
                          <span className="absolute top-4 right-4 text-2xs px-2 py-1 tracking-wide rounded-sm bg-navy/80 text-gold border border-gold/30">
                            {t('Caja + papeles', 'Box + papers')}
                          </span>
                        )}
                      </div>
                    </Link>
                    <div className="p-7">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mb-1">
                            {featuredWatches?.[0]?.brand}
                          </p>
                          <Link href={`/product-detail?slug=${featuredWatches?.[0]?.slug}`}>
                            <h3 className="font-display text-3xl text-offwhite hover:text-gold transition-colors">
                              {featuredWatches?.[0]?.model}
                            </h3>
                          </Link>
                          <p className="text-2xs text-offwhite/50 mt-1">
                            Ref. {featuredWatches?.[0]?.reference}{featuredWatches?.[0]?.year ? ` · ${featuredWatches?.[0]?.year}` : ''} · {featuredWatches?.[0]?.caseSizeMm}mm
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="font-display text-2xl text-offwhite">{formatPrice(featuredWatches?.[0]?.priceUsd)}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between mt-6 pt-5 border-t border-gold/10">
                        <Link href={`/product-detail?slug=${featuredWatches?.[0]?.slug}`} className="text-2xs text-offwhite tracking-wide-lg uppercase hover:text-gold transition-colors font-medium">
                          {t('Ver detalles', 'View details')}
                        </Link>
                        <a
                        href={`https://wa.me/50767313004?text=${encodeURIComponent(`Hola, me interesa el ${featuredWatches?.[0]?.brand} ${featuredWatches?.[0]?.model} Ref. ${featuredWatches?.[0]?.reference}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-gold transition-colors">
                        
                          {t('Consultar', 'Inquire')}
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              }

              {/* Two smaller cards stacked */}
              <div className="md:col-span-5 flex flex-col gap-6">
                {featuredWatches?.slice(1, 3)?.map((watch, i) =>
                <div key={watch?.id} className="watch-card group flex-1">
                    <Link href={`/product-detail?slug=${watch?.slug}`} className="block">
                      <div className="card-image relative overflow-hidden" style={{ aspectRatio: '16/9' }}>
                        <AppImage
                        src={watch?.images?.[0]}
                        alt={`${watch?.brand} ${watch?.model} ${watch?.reference}`}
                        fill
                        sizes="(max-width: 768px) 100vw, 40vw"
                        className="object-cover" />
                      
                        {watch?.condition && (
                          <span className={`absolute top-3 left-3 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${
                        watch?.condition === 'Mint' ? 'badge-mint' :
                        watch?.condition === 'Excellent' ? 'badge-excellent' : 'badge-good'}`
                        }>
                            {watch?.condition === 'Mint' ? t('Mint', 'Mint') :
                          watch?.condition === 'Excellent' ? t('Excelente', 'Excellent') : t('Bueno', 'Good')}
                          </span>
                        )}
                        {watch?.hasBox && watch?.hasPapers && (
                          <span className="absolute top-3 right-3 text-2xs px-2 py-1 tracking-wide rounded-sm bg-navy/80 text-gold border border-gold/30">
                            {t('Caja + papeles', 'Box + papers')}
                          </span>
                        )}
                      </div>
                    </Link>
                    <div className="p-5">
                      <div className="flex justify-between items-start gap-2 mb-1">
                        <div>
                          <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mb-1">{watch?.brand}</p>
                          <Link href={`/product-detail?slug=${watch?.slug}`}>
                            <h3 className="font-display text-xl text-offwhite hover:text-gold transition-colors">
                              {watch?.model}
                            </h3>
                          </Link>
                        </div>
                        <p className="font-display text-lg text-offwhite flex-shrink-0">{formatPrice(watch?.priceUsd)}</p>
                      </div>
                      <p className="text-2xs text-offwhite/50 mb-3">Ref. {watch?.reference}{watch?.year ? ` · ${watch?.year}` : ''} · {watch?.caseSizeMm}mm</p>
                      <div className="flex items-center justify-between pt-3 border-t border-gold/10">
                        <Link href={`/product-detail?slug=${watch?.slug}`} className="text-2xs text-offwhite tracking-wide-lg uppercase hover:text-gold transition-colors font-medium">
                          {t('Ver detalles', 'View details')}
                        </Link>
                        <a
                        href={`https://wa.me/50767313004?text=${encodeURIComponent(`Hola, me interesa el ${watch?.brand} ${watch?.model} Ref. ${watch?.reference}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-gold transition-colors">
                        
                          {t('Consultar', 'Inquire')}
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 4th card — full width on mobile, spanning below */}
            {featuredWatches?.[3] &&
            <div className="mt-6">
                <WatchCard watch={featuredWatches?.[3]} />
              </div>
            }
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
                <div className="rounded-organic overflow-hidden aspect-[3/4]">
                  <AppImage
                    src="https://img.rocket.new/generatedImages/rocket_gen_img_18ae0a80e-1772218703686.png"
                    alt="Panama Treasures luxury watch showroom interior"
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover" />
                  
                  <div className="absolute inset-0 bg-gradient-to-t from-navy/30 to-transparent" />
                </div>
                {/* Floating stat */}
                <div className="absolute -bottom-6 -right-4 md:right-8 bg-navy border border-gold/20 p-6 w-48">
                  <p className="font-display text-4xl text-gold mb-1">Est.</p>
                  <p className="text-2xs text-offwhite/60 tracking-wide uppercase">
                    {t('Ciudad de Panamá · 2026', 'Panama City · 2026')}
                  </p>
                </div>
              </div>

              {/* Text block */}
              <div className="lg:pl-8">
                <div className="flex items-center gap-4 mb-6">
                  <div className="gold-line" />
                  <p className="text-2xs text-gold tracking-ultra uppercase">
                    {t('Nuestra historia', 'Our story')}
                  </p>
                </div>
                <h2 className="font-display text-4xl md:text-5xl text-offwhite leading-tight mb-6">
                  {t('Un boutique de coleccionistas &', 'A collectors\' boutique &')}
                  <br />
                  <span className="italic text-gold-gradient">{t('guardianes de tesoros', 'treasure keepers')}</span>
                </h2>
                <p className="text-offwhite/60 leading-relaxed mb-6 text-sm">
                  {t(
                    'Panama Treasures fue fundada en 2026 como un boutique de coleccionistas y guardianes de tesoros en el corazón de la Ciudad de Panamá. Nos especializamos en metales preciosos, joyería fina, monedas antiguas y relojes de lujo — no somos fabricantes, somos curadores.',
                    'Panama Treasures was founded in 2026 as a collectors\' boutique and treasure keepers in the heart of Panama City. We specialize in precious metals, fine jewelry, antique coins, and luxury watches — we are not manufacturers, we are curators.'
                  )}
                </p>
                <ul className="space-y-4 mb-10">
                  {[
                  t('Verificación de cada pieza', 'Verification of every piece'),
                  t('Documentación y procedencia verificada', 'Verified documentation and provenance'),
                  t('Garantía de satisfacción completa', 'Complete satisfaction guarantee')]?.
                  map((item, i) =>
                  <li key={i} className="flex items-center gap-4 group">
                      <span className="w-8 h-px bg-gold flex-shrink-0 group-hover:w-12 transition-all duration-300" />
                      <span className="text-2xs text-offwhite/50 tracking-wide uppercase">{item}</span>
                    </li>
                  )}
                </ul>
                <Link href="/about" className="btn-primary inline-block">
                  {t('Conocer más', 'Learn more')}
                </Link>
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
                  {t('Consulta con', 'Speak with')}
                  <br />
                  <span className="italic text-gold-gradient">{t('nuestros expertos', 'our experts')}</span>
                </h2>
                <p className="text-offwhite/50 text-sm leading-relaxed mb-8 max-w-sm">
                  {t(
                    'Visítanos en Ciudad de Panamá o contáctanos por WhatsApp. Responderemos lo antes posible.',
                    'Visit us in Panama City or contact us via WhatsApp. We will respond as soon as possible.'
                  )}
                </p>
                <div className="flex flex-wrap gap-4">
                  <a
                    href="https://wa.me/50767313004"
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

              {/* Image right fading */}
              <div className="absolute top-0 right-0 w-full md:w-1/2 h-full">
                <AppImage
                  src="https://img.rocket.new/generatedImages/rocket_gen_img_11fa5f62c-1774313513282.png"
                  alt="Luxury watch detail — Panama Treasures showroom"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover opacity-40 md:opacity-60" />
                
                <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/50 to-transparent" />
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

export default function Homepage() {
  return (
    <LanguageProvider>
      <HomepageContent />
    </LanguageProvider>);

}