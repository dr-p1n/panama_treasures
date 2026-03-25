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
  const [calendlyOpen, setCalendlyOpen] = useState(false);

  useEffect(() => {
    setHeroVisible(true);
  }, []);

  // Placeholder Calendly URL — replace with real account URL when available
  const CALENDLY_URL = 'https://calendly.com/placeholder/consultation';

  // Structured data
  const jewelryStoreSchema = {
    '@context': 'https://schema.org',
    '@type': 'JewelryStore',
    name: 'Panama Treasures',
    description: 'Panama City\'s premier dealer in precious metals, fine jewelry, luxury watches, and collectors\' items.',
    url: 'https://panamatreasures.com',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Panama City',
      addressCountry: 'PA'
    },
    priceRange: '$$$',
    availableLanguage: [
    { '@type': 'Language', name: 'English' },
    { '@type': 'Language', name: 'Spanish' }]

  };

  return (
    <>
      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'JewelryStore',
          name: 'Panama Treasures',
          description: 'Panama City\'s premier dealer in precious metals, fine jewelry, luxury watches, and collectors\' items.',
          url: 'https://panamatreasures.com',
          address: {
            '@type': 'PostalAddress',
            addressLocality: 'Panama City',
            addressCountry: 'PA'
          },
          priceRange: '$$$',
          availableLanguage: [
            { '@type': 'Language', name: 'English' },
            { '@type': 'Language', name: 'Spanish' }
          ]
        }) }} />
      {/* Calendly Modal */}
      {calendlyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-2xl rounded-none shadow-2xl overflow-hidden relative">
            <div className="flex items-center justify-between bg-navy px-6 py-4 border-b border-gold/20">
              <p className="text-offwhite text-sm font-medium tracking-wide">
                {t('Reservar Consulta', 'Book a Consultation')}
              </p>
              <button
                onClick={() => setCalendlyOpen(false)}
                className="text-offwhite/60 hover:text-gold transition-colors"
                aria-label="Close">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="w-full" style={{ height: '580px' }}>
              <iframe
                src={CALENDLY_URL}
                width="100%"
                height="100%"
                frameBorder="0"
                title="Book a Consultation — Panama Treasures"
              />
            </div>
          </div>
        </div>
      )}
      <div className="page-enter">
        <Header />

        {/* ═══════════════════════════════════════
              HERO — Cinematic full-bleed dark navy
              Template 2 structure + Template 1 typography
           ═══════════════════════════════════════ */}
        <section
          ref={heroRef}
          className="relative min-h-screen overflow-hidden bg-navy flex items-end">
          
          {/* Background image */}
          <div className="absolute inset-0">
            <AppImage
              src="https://images.unsplash.com/photo-1690220108593-3e1f8afb4d6b"
              alt="Luxury watch collection — Panama Treasure"
              fill
              priority
              className="object-cover opacity-30"
              sizes="100vw" />
            
            {/* Gradient overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/60 to-navy/20" />
            <div className="absolute inset-0 bg-gradient-to-r from-navy/80 via-transparent to-transparent" />
          </div>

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
                  
                    <div className="w-10 h-10 overflow-hidden flex-shrink-0 bg-offwhite-dark">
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
                  {t('Metales, joyas', 'Precious metals,')}
                </span>
                <span className="block text-5xl md:text-7xl lg:text-[7rem] xl:text-[8.5rem] font-light tracking-tight text-gold-gradient italic">
                  {t('relojes & coleccionables', 'jewelry & watches')}
                </span>
                <span className="block text-5xl md:text-7xl lg:text-[7rem] xl:text-[8.5rem] font-light tracking-tight">
                  {t('en Ciudad de Panamá', 'in Panama City')}
                </span>
              </h1>

              {/* Subheadline */}
              <p className="text-offwhite/60 text-sm md:text-base max-w-lg leading-relaxed mb-10 font-light">
                {t(
                  'Compramos y vendemos metales preciosos, joyería fina, relojes de lujo y artículos de colección. Cada pieza verificada por nuestros expertos con décadas de experiencia.',
                  'We buy and sell precious metals, fine jewelry, luxury watches, and collectors\' items. Every piece verified by our experts with decades of experience.'
                )}
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-4">
                <Link href="/collection" className="btn-primary inline-block">
                  {t('Ver Colección', 'View Collection')}
                </Link>
                <a
                  href="https://wa.me/50768000000"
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

                text: t('Autenticación garantizada', 'Guaranteed authentication')
              },
              {
                icon:
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                    </svg>,

                text: t('Compramos tu pieza', 'We buy your items')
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
              }]?.map((item, i) =>
              <div key={i} className="flex items-center gap-3">
                  <span className="text-gold opacity-70">{item?.icon}</span>
                  <span className="text-offwhite/60 text-2xs tracking-wide uppercase">{item?.text}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════
              SERVICES TABLE + CONSULTATION CTA
           ═══════════════════════════════════════ */}
        <section className="py-24 bg-offwhite px-6">
          <div className="max-w-6xl mx-auto">
            {/* Section header */}
            <div className="text-center mb-14">
              <div className="flex items-center justify-center gap-4 mb-4">
                <div className="gold-line" />
                <p className="text-2xs text-gold tracking-ultra uppercase">
                  {t('Lo que hacemos', 'What we do')}
                </p>
                <div className="gold-line" />
              </div>
              <h2 className="font-display text-4xl md:text-5xl text-navy leading-tight">
                {t('Nuestros', 'Our')}
                <span className="italic text-gold-gradient"> {t('Servicios', 'Services')}</span>
              </h2>
            </div>

            {/* Two horizontal translucent boxes side by side */}
            <div className="flex flex-col lg:flex-row gap-6 items-stretch mb-14">

              {/* Services Table Box */}
              <div className="flex-1 bg-white/60 backdrop-blur-sm border border-gold/15 overflow-hidden">
                {/* Table header */}
                <div className="bg-navy/90 backdrop-blur-sm grid grid-cols-3">
                  <div className="px-6 py-4 text-2xs text-gold tracking-ultra uppercase font-medium">
                    {t('Categoría', 'Category')}
                  </div>
                  <div className="px-4 py-4 text-2xs text-gold tracking-ultra uppercase font-medium text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M12 5v14M5 12l7-7 7 7" />
                      </svg>
                      {t('Compramos', 'We Buy')}
                    </div>
                  </div>
                  <div className="px-4 py-4 text-2xs text-gold tracking-ultra uppercase font-medium text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M12 19V5M5 12l7 7 7-7" />
                      </svg>
                      {t('Vendemos', 'We Sell')}
                    </div>
                  </div>
                </div>

                {/* Table rows */}
                {[
                  {
                    category: t('Plata', 'Silver'),
                    icon: (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="9" /><path d="M12 7v10M9 9.5h4.5a2 2 0 010 4H9" />
                      </svg>
                    ),
                    buy: true, sell: true,
                  },
                  {
                    category: t('Oro', 'Gold'),
                    icon: (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    ),
                    buy: true, sell: true,
                  },
                  {
                    category: t('Relojes de Lujo', 'Luxury Watches'),
                    icon: (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="7" /><path d="M12 9v3l2 2M9 3h6M9 21h6" />
                      </svg>
                    ),
                    buy: true, sell: true,
                  },
                  {
                    category: t('Artículos de Colección', "Collectors' Items"),
                    icon: (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                      </svg>
                    ),
                    buy: true, sell: true,
                  },
                ]?.map((row, i) => (
                  <div
                    key={i}
                    className={`grid grid-cols-3 border-b border-gold/10 last:border-b-0 ${i % 2 === 0 ? 'bg-white/40' : 'bg-offwhite/40'} hover:bg-gold/5 transition-colors`}>
                    <div className="px-6 py-4 flex items-center gap-3">
                      <span className="text-gold flex-shrink-0">{row?.icon}</span>
                      <span className="text-navy font-medium text-sm">{row?.category}</span>
                    </div>
                    <div className="px-4 py-4 flex items-center justify-center">
                      {row?.buy ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gold/10 text-gold">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </span>
                      ) : <span className="text-charcoal-muted/30">—</span>}
                    </div>
                    <div className="px-4 py-4 flex items-center justify-center">
                      {row?.sell ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gold/10 text-gold">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </span>
                      ) : <span className="text-charcoal-muted/30">—</span>}
                    </div>
                  </div>
                ))}
              </div>

              {/* Book a Consultation Box */}
              <div className="lg:w-80 xl:w-96 bg-navy/85 backdrop-blur-sm border border-gold/20 flex flex-col justify-center p-8 relative overflow-hidden">
                <div className="absolute inset-0 opacity-5 pointer-events-none">
                  <div className="absolute top-0 left-0 w-48 h-48 rounded-full bg-gold -translate-x-1/2 -translate-y-1/2" />
                  <div className="absolute bottom-0 right-0 w-48 h-48 rounded-full bg-gold translate-x-1/2 translate-y-1/2" />
                </div>
                <div className="relative z-10">
                  <div className="flex items-center gap-3 mb-5">
                    <div className="gold-line" />
                    <p className="text-2xs text-gold tracking-ultra uppercase">
                      {t('Asesoría personalizada', 'Personalized advisory')}
                    </p>
                  </div>
                  <h3 className="font-display text-2xl md:text-3xl text-offwhite mb-3 leading-tight">
                    {t('¿Listo para', 'Ready to')}
                    <span className="italic text-gold-gradient"> {t('comenzar?', 'get started?')}</span>
                  </h3>
                  <p className="text-offwhite/50 text-xs leading-relaxed mb-7">
                    {t(
                      'Agenda una consulta gratuita con nuestros expertos. Te asesoramos sobre compra, venta y valoración.',
                      'Schedule a free consultation with our experts. We advise you on buying, selling, and valuation.'
                    )}
                  </p>
                  <button
                    onClick={() => setCalendlyOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-2 bg-gold text-navy px-6 py-3.5 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-gold-light transition-colors">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    {t('Reservar Consulta', 'Book a Consultation')}
                  </button>
                </div>
              </div>
            </div>

            {/* Free Download CTA — Collectors' Watches Market Report */}
            <div className="bg-white/60 backdrop-blur-sm border border-gold/15 p-7 flex flex-col sm:flex-row items-center gap-6">
              <div className="flex-shrink-0 w-12 h-12 bg-gold/10 border border-gold/20 flex items-center justify-center text-gold">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="12" y1="18" x2="12" y2="12" />
                  <polyline points="9 15 12 18 15 15" />
                </svg>
              </div>
              <div className="flex-1 text-center sm:text-left">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-1">
                  {t('Descarga gratuita', 'Free Download')}
                </p>
                <p className="text-navy font-medium text-sm">
                  {t(
                    'Informe de Mercado de Relojes de Colección 2026',
                    "Collectors' Watches Market Report 2026"
                  )}
                </p>
                <p className="text-charcoal-muted text-xs mt-0.5">
                  {t(
                    'Tendencias, valoraciones y oportunidades de inversión en relojes de lujo.',
                    'Trends, valuations, and investment opportunities in luxury watches.'
                  )}
                </p>
              </div>
              <a
                href="/assets/collectors-watches-market-report-2026.pdf"
                download
                className="flex-shrink-0 inline-flex items-center gap-2 bg-navy text-offwhite border border-navy px-6 py-3 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-navy/80 transition-colors whitespace-nowrap">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                {t('Descargar PDF', 'Download PDF')}
              </a>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════
              FEATURED WATCHES — Bento asymmetric grid
           ═══════════════════════════════════════ */}
        <section className="py-24 bg-white px-6">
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
                <h2 className="font-display text-4xl md:text-5xl lg:text-6xl text-navy leading-tight">
                  {t('Piezas', 'Featured')}
                  <span className="italic text-gold-gradient"> {t('destacadas', 'pieces')}</span>
                </h2>
              </div>
              <Link
                href="/collection"
                className="text-2xs text-navy tracking-wide-lg uppercase border-b border-navy/30 pb-1 hover:border-gold hover:text-gold transition-all flex items-center gap-2">
                
                {t('Ver toda la colección', 'View all watches')}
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
                      
                        <span className={`absolute top-4 left-4 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${
                      featuredWatches?.[0]?.condition === 'Mint' ? 'badge-mint' :
                      featuredWatches?.[0]?.condition === 'Excellent' ? 'badge-excellent' : 'badge-good'}`
                      }>
                          {featuredWatches?.[0]?.condition === 'Mint' ? t('Mint', 'Mint') :
                        featuredWatches?.[0]?.condition === 'Excellent' ? t('Excelente', 'Excellent') : t('Bueno', 'Good')}
                        </span>
                      </div>
                    </Link>
                    <div className="p-7">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <p className="text-2xs text-charcoal-muted tracking-ultra uppercase mb-1">
                            {featuredWatches?.[0]?.brand}
                          </p>
                          <Link href={`/product-detail?slug=${featuredWatches?.[0]?.slug}`}>
                            <h3 className="font-display text-3xl text-navy hover:text-gold transition-colors">
                              {featuredWatches?.[0]?.model}
                            </h3>
                          </Link>
                          <p className="text-2xs text-charcoal-muted mt-1">
                            Ref. {featuredWatches?.[0]?.reference} · {featuredWatches?.[0]?.year}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="font-display text-2xl text-navy">{formatPrice(featuredWatches?.[0]?.priceUsd)}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between mt-6 pt-5 border-t border-offwhite-dark">
                        <Link href={`/product-detail?slug=${featuredWatches?.[0]?.slug}`} className="text-2xs text-navy tracking-wide-lg uppercase hover:text-gold transition-colors font-medium">
                          {t('Ver detalles', 'View details')}
                        </Link>
                        <a
                        href={`https://wa.me/50768000000?text=${encodeURIComponent(`Hola, me interesa el ${featuredWatches?.[0]?.brand} ${featuredWatches?.[0]?.model} Ref. ${featuredWatches?.[0]?.reference}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-2xs text-charcoal-muted tracking-wide uppercase hover:text-gold transition-colors">
                        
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
                      
                        <span className={`absolute top-3 left-3 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${
                      watch?.condition === 'Mint' ? 'badge-mint' :
                      watch?.condition === 'Excellent' ? 'badge-excellent' : 'badge-good'}`
                      }>
                          {watch?.condition === 'Mint' ? t('Mint', 'Mint') :
                        watch?.condition === 'Excellent' ? t('Excelente', 'Excellent') : t('Bueno', 'Good')}
                        </span>
                      </div>
                    </Link>
                    <div className="p-5">
                      <div className="flex justify-between items-start gap-2 mb-1">
                        <div>
                          <p className="text-2xs text-charcoal-muted tracking-ultra uppercase mb-1">{watch?.brand}</p>
                          <Link href={`/product-detail?slug=${watch?.slug}`}>
                            <h3 className="font-display text-xl text-navy hover:text-gold transition-colors">
                              {watch?.model}
                            </h3>
                          </Link>
                        </div>
                        <p className="font-display text-lg text-navy flex-shrink-0">{formatPrice(watch?.priceUsd)}</p>
                      </div>
                      <p className="text-2xs text-charcoal-muted mb-3">Ref. {watch?.reference} · {watch?.year}</p>
                      <div className="flex items-center justify-between pt-3 border-t border-offwhite-dark">
                        <Link href={`/product-detail?slug=${watch?.slug}`} className="text-2xs text-navy tracking-wide-lg uppercase hover:text-gold transition-colors font-medium">
                          {t('Ver detalles', 'View details')}
                        </Link>
                        <a
                        href={`https://wa.me/50768000000?text=${encodeURIComponent(`Hola, me interesa el ${watch?.brand} ${watch?.model} Ref. ${watch?.reference}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-2xs text-charcoal-muted tracking-wide uppercase hover:text-gold transition-colors">
                        
                          {t('Consultar', 'Inquire')}
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 4th card — full width on mobile */}
            {featuredWatches?.[3] &&
            <div className="mt-6">
                <WatchCard watch={featuredWatches?.[3]} />
              </div>
            }
          </div>
        </section>

        {/* ═══════════════════════════════════════
              ABOUT PREVIEW — Split layout
           ═══════════════════════════════════════ */}
        <section className="py-24 bg-white px-6">
          <div className="max-w-7xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
              {/* Image block */}
              <div className="relative">
                <div className="rounded-organic overflow-hidden aspect-[3/4]">
                  <AppImage
                    src="https://img.rocket.new/generatedImages/rocket_gen_img_18ae0a80e-1772218703686.png"
                    alt="Panama Treasures luxury showroom interior with jewelry and watches"
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-navy/30 to-transparent" />
                </div>
                {/* Floating stat */}
                <div className="absolute -bottom-6 -right-4 md:right-8 bg-navy border border-gold/20 p-6 w-48">
                  <p className="font-display text-4xl text-gold mb-1">15+</p>
                  <p className="text-2xs text-offwhite/60 tracking-wide uppercase">
                    {t('Años de experiencia', 'Years of experience')}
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
                <h2 className="font-display text-4xl md:text-5xl text-navy leading-tight mb-6">
                  {t('Expertos en', 'Experts in')}
                  <br />
                  <span className="italic text-gold-gradient">{t('metales & coleccionables', 'metals & collectibles')}</span>
                </h2>
                <p className="text-charcoal-light leading-relaxed mb-6 text-sm">
                  {t(
                    'Panama Treasures nació de la pasión por las piezas de valor. Desde nuestra tienda física en Ciudad de Panamá, compramos y vendemos metales preciosos, joyería fina, relojes de lujo y artículos de colección — cada uno autenticado por expertos certificados.',
                    'Panama Treasures was born from a passion for valuable pieces. From our physical store in Panama City, we buy and sell precious metals, fine jewelry, luxury watches, and collectors\' items — each authenticated by certified experts.'
                  )}
                </p>
                <ul className="space-y-4 mb-10">
                  {[
                  t('Metales preciosos: oro, plata, platino', 'Precious metals: gold, silver, platinum'),
                  t('Joyería fina y relojes de lujo', 'Fine jewelry & luxury watches'),
                  t('Artículos de colección y antigüedades', 'Collectors\' items & antiques')]?.map((item, i) =>
                  <li key={i} className="flex items-center gap-4 group">
                      <span className="w-8 h-px bg-gold flex-shrink-0 group-hover:w-12 transition-all duration-300" />
                      <span className="text-2xs text-charcoal-muted tracking-wide uppercase">{item}</span>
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
              DARK CTA BANNER
           ═══════════════════════════════════════ */}
        <section className="px-6 py-12 bg-offwhite">
          <div className="max-w-7xl mx-auto">
            <div className="bg-navy rounded-none md:rounded-[40px] overflow-hidden relative min-h-[400px] flex items-center">
              {/* Content left */}
              <div className="relative z-10 p-10 md:p-16 max-w-xl">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
                  {t('¿Quieres vender o comprar?', 'Looking to buy or sell?')}
                </p>
                <h2 className="font-display text-4xl md:text-5xl lg:text-6xl text-offwhite leading-tight mb-8">
                  {t('Consulta con', 'Speak with')}
                  <br />
                  <span className="italic text-gold-gradient">{t('nuestros expertos', 'our experts')}</span>
                </h2>
                <p className="text-offwhite/50 text-sm leading-relaxed mb-8 max-w-sm">
                  {t(
                    'Compramos y vendemos metales preciosos, joyería, relojes y coleccionables. Visítanos en Ciudad de Panamá o contáctanos por WhatsApp — respondemos en menos de 2 horas.',
                    'We buy and sell precious metals, jewelry, watches, and collectibles. Visit us in Panama City or reach us via WhatsApp — we respond in under 2 hours.'
                  )}
                </p>
                <div className="flex flex-wrap gap-4">
                  <a
                    href="https://wa.me/50768000000"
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
                  src="https://img.rocket.new/generatedImages/rocket_gen_img_16a8190cf-1774313515321.png"
                  alt="Luxury jewelry and watches at Panama Treasures showroom"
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
    </>
  );

}

export default function Homepage() {
  return (
    <LanguageProvider>
      <HomepageContent />
    </LanguageProvider>);

}