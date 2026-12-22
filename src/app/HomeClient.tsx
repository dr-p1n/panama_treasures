'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import { CampaignSplash, CampaignCountdownBand } from '@/components/CampaignPromo';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import { Silhouette, SILHOUETTES, type SilhouetteName } from '@/components/Silhouettes';
import { getFeaturedWatches } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { STOREFRONT_IMAGE, brandEntity, watchImage, webPage } from '@/lib/schema';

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
        image: watchImage(w),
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homePageSchema) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(featuredWatchesSchema) }} />

      <div className="page-enter">
        <CampaignSplash />
        <Header />

        {/* ═══════════════════════════════════════
             HERO — Cinematic full-bleed dark navy
             Template 2 structure + Template 1 typography
          ═══════════════════════════════════════ */}
        <section
          ref={heroRef}
          className="relative min-h-screen overflow-hidden bg-navy flex flex-col">

          {/* Clean dark background — no image, luxury simplicity */}
          <div className="absolute inset-0 bg-navy" />

          {/* Subtle grid overlay */}
          <div className="grid-overlay-subtle" />

          {/* Spacer matching the fixed header's height (144px at rest). The
              header is transparent and overlaps the section rather than
              reserving space, so centering the content block against the
              full viewport left it reading top-light with dead air below
              the CTAs. Centering it against the space beneath the header
              instead balances it against what's actually visible. */}
          <div className="shrink-0 h-36" aria-hidden="true" />

          {/* Countdown of every campaign that is on or about to start; renders nothing while there is none. */}
          <CampaignCountdownBand />

          {/* Hero content — centered as a symmetrical block, not pinned to
              the left third of the frame */}
          <div className="relative z-10 flex-1 flex items-center">
          <div className="max-w-7xl mx-auto px-6 w-full">
            <div className={`flex flex-col items-center text-center transition-all duration-1000 ${heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>
              {/* Main headline — what the shop is, in one line */}
              <h1
                className="font-display text-offwhite leading-[1.05] tracking-tight text-balance text-4xl md:text-6xl lg:text-7xl xl:text-[5.25rem] font-light mb-8 max-w-5xl"
                style={{ fontFamily: 'var(--font-nunito), Nunito, sans-serif' }}>
                {t(
                  'Compra y venta de relojes de colección, oro y piedras preciosas',
                  'The house of collector watches, gold and precious stones.'
                )}
              </h1>

              {/* One subtext: what the shop does, to what, then the sourcing
                  angle. "joyería" and "relojes de alta gama" are tracked
                  keywords that left the H1 when it changed, so the Spanish
                  keeps them. "Tasamos" is a service the shop already
                  advertises on /services, /sell-to-us and the FAQ; it is free
                  and attached to buying or consigning, not a standalone
                  insurance appraisal. */}
              <p
                data-speakable
                className="text-offwhite/75 text-base md:text-lg lg:text-xl font-light tracking-wide max-w-3xl leading-relaxed mb-10"
                style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif' }}>
                {t(
                  'Compramos, vendemos y tasamos relojes de alta gama · oro · joyería · piedras preciosas — Compra de herencias y artículos de colección',
                  'We buy, sell and appraise designer watches · gold · jewelry · precious stones — Estate buyers and collector items'
                )}
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center justify-center gap-4">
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

                <p className="text-2xs text-gold-dark tracking-ultra uppercase">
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
                  'Compramos oro. Compramos y vendemos relojes de alta gama, joyas, monedas antiguas y piedras preciosas. Asesórate gratis con nosotros.',
                  'We buy gold. We buy and sell high-end watches, jewelry, antique coins and precious stones. Get free advice from our experts.'
                )}
              </p>
            </div>

            {/* One table (Categoría · Compramos · Vendemos) with the advisory card
                beside it: two equal-width, equal-height panels, centred as a pair.
                Stacked on phones. */}
            <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 items-stretch">
              {/* Services table */}
              <div className="panel-glass overflow-hidden flex flex-col">
                <div className="grid grid-cols-[minmax(0,1.25fr)_1fr_1fr] border-b border-gold/10 px-5 md:px-6 py-5">
                  <span className="text-2xs text-offwhite/50 tracking-ultra uppercase">{t('Categoría', 'Category')}</span>
                  <span className="text-2xs text-gold-dark tracking-widest md:tracking-ultra uppercase text-center">↑ {t('Compramos', 'We Buy')}</span>
                  <span className="text-2xs text-gold-dark tracking-widest md:tracking-ultra uppercase text-center">↓ {t('Vendemos', 'We Sell')}</span>
                </div>
                {/* Category names follow /precious-metals so the site calls the
                    same thing by the same name, but keep the words the homepage
                    already ranked on — "antique coins" and "fine jewelry" are
                    both tracked, so they are widened rather than replaced.
                    Julio confirmed (2026-11-12) that the shop sells fine
                    jewelry and gemstones as well as buying them. */}
                {([
                  { silhouette: 'bullion', name: t('Oro', 'Gold'), buys: true, sells: true },
                  { silhouette: 'coin', name: t('Plata', 'Silver'), buys: true, sells: true },
                  { silhouette: 'watch', name: t('Relojes de lujo', 'Luxury watches'), buys: true, sells: true },
                  { silhouette: 'gem', name: t('Diamantes y piedras preciosas', 'Diamonds & gemstones'), buys: true, sells: true },
                  // A ring, not the necklace used on /precious-metals: the
                  // necklace's hairline chain disappears at this size and ends
                  // up looking like the watch two rows up.
                  { silhouette: 'ring', name: t('Joyería fina', 'Fine jewelry'), buys: true, sells: true },
                  { silhouette: 'coins', name: t('Monedas antiguas y lingotes', 'Antique coins & bullion'), buys: true, sells: true },
                ] as { silhouette: SilhouetteName; name: string; buys: boolean; sells: boolean }[]).map((item) => (
                  <div key={item.silhouette} className="grid grid-cols-[minmax(0,1.25fr)_1fr_1fr] items-center flex-1 px-5 md:px-6 py-4 border-b border-gold/5 last:border-b-0 hover:bg-white/5 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <Silhouette size={26} className="w-[26px] h-[26px] shrink-0 text-gold">
                        {SILHOUETTES[item.silhouette]}
                      </Silhouette>
                      <span className="text-offwhite/80 text-sm">{item.name}</span>
                    </div>
                    {[item.buys, item.sells].map((yes, c) => (
                      <div key={c} className="text-center">
                        {yes ? (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gold inline-block" role="img" aria-label={t('Sí', 'Yes')}><polyline points="20 6 9 17 4 12" /></svg>
                        ) : (
                          <span className="text-offwhite/25 text-sm" aria-label={t('No', 'No')}>—</span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {/* Advisory CTA — the table's twin: same width, same height */}
              <div className="panel-glass px-6 md:px-10 py-10 flex flex-col items-center justify-center text-center">
                <h3 className="font-subhead text-3xl text-offwhite leading-tight mb-4">
                  {t('Agenda tu visita sin compromiso', 'Book a visit, no strings attached')}
                </h3>
                <p className="text-offwhite/50 text-sm leading-relaxed mb-8 max-w-sm">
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