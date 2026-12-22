'use client';
import React, { useState, useMemo, useLayoutEffect } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CompareProvider } from '@/context/CompareContext';
import CompareTray from '@/components/CompareTray';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import { markOpenedFromCatalog } from '@/components/BackToCollection';
import { watches } from '@/data/watches';
import { brandEntity, watchImage } from '@/lib/schema';

function brandToSlug(brand: string): string {
  return brand
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const ALL_BRANDS = Array.from(new Set(watches.filter(w => w.status === 'Available').map(w => w.brand))).sort();

type BrandFilter = 'All' | string;
type PriceFilter = 'All' | 'under500' | '500-1499' | '1500-4999' | '5000-14999' | '15000+';
type MovementFilter = 'All' | 'Automatic' | 'Quartz' | 'Mechanic';
type SortOption = 'price-high' | 'price-low' | 'brand';

type T = (es: string, en: string) => string;

// Phones show the list this many at a time.
const PHONE_PAGE = 12;

const PRICE_OPTIONS: { val: PriceFilter; label: (t: T) => string }[] = [
  { val: 'All', label: (t) => t('Todos', 'All') },
  { val: 'under500', label: () => '< $500' },
  { val: '500-1499', label: () => '$500–$1.5K' },
  { val: '1500-4999', label: () => '$1.5K–$5K' },
  { val: '5000-14999', label: () => '$5K–$15K' },
  { val: '15000+', label: () => '$15K+' },
];

const MOVEMENT_OPTIONS: { val: MovementFilter; label: (t: T) => string }[] = [
  { val: 'All', label: (t) => t('Todos', 'All') },
  { val: 'Automatic', label: (t) => t('Automático', 'Automatic') },
  { val: 'Quartz', label: (t) => t('Cuarzo', 'Quartz') },
  { val: 'Mechanic', label: (t) => t('Mecánico', 'Mechanic') },
];

const availableWatches = watches.filter(w => w.status === 'Available');

const collectionSchema = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Panama Treasures — Luxury Watch Collection',
  description: 'Curated selection of pre-owned luxury watches for sale in Panama City. Rolex, Cartier, Omega, Longines, TAG Heuer, Tudor, and more.',
  url: 'https://panamatreasures.com/collection',
  numberOfItems: availableWatches.length,
  itemListElement: availableWatches.map((w, i) => ({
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
        seller: { '@type': 'Organization', name: 'Panama Treasures' },
      },
      url: `https://panamatreasures.com/product/${w.slug}`,
    },
  })),
};

function CollectionContent() {
  const { t } = useLanguage();
  const [brand, setBrand] = useState<BrandFilter>('All');
  const [price, setPrice] = useState<PriceFilter>('All');
  const [movement, setMovement] = useState<MovementFilter>('All');
  const [boxPapersOnly, setBoxPapersOnly] = useState(false);
  const [sort, setSort] = useState<SortOption>('price-high');
  // Phones only: the boxes and the sort buttons stay folded away so the sticky bar leaves room for the watches.
  const [showFilters, setShowFilters] = useState(false);
  // Phones only: how far "Ver más" has been opened, for one combination of filters and order; any other starts at the first page.
  const view = [brand, price, movement, boxPapersOnly, sort].join('|');
  const [opened, setOpened] = useState({ view: '', n: PHONE_PAGE });
  const shown = opened.view === view ? opened.n : PHONE_PAGE;

  // Coming back from a watch: filters, order and how far the list was opened are kept in this history entry, and are put back
  // before the browser restores the scroll.
  useLayoutEffect(() => {
    const saved = window.history.state?.ptList;
    if (!saved) return;
    setBrand(saved.brand);
    setPrice(saved.price);
    setMovement(saved.movement);
    setBoxPapersOnly(saved.boxPapersOnly);
    setSort(saved.sort);
    setOpened(saved.opened);
  }, []);

  // Runs on every click on the page, so the entry is up to date whichever link takes the visitor away.
  const remember = (e: React.MouseEvent) => {
    window.history.replaceState({ ...window.history.state, ptList: { brand, price, movement, boxPapersOnly, sort, opened } }, '');
    if ((e.target as Element).closest('a[href^="/product/"]')) markOpenedFromCatalog();
  };

  const filtered = useMemo(() => {
    let result = watches.filter(w => w.status === 'Available');

    if (brand !== 'All') result = result.filter(w => w.brand === brand);
    if (movement !== 'All') result = result.filter(w => w.movement === movement);
    if (boxPapersOnly) result = result.filter(w => w.hasBox && w.hasPapers);

    if (price === 'under500') result = result.filter(w => w.priceUsd < 500);
    if (price === '500-1499') result = result.filter(w => w.priceUsd >= 500 && w.priceUsd < 1500);
    if (price === '1500-4999') result = result.filter(w => w.priceUsd >= 1500 && w.priceUsd < 5000);
    if (price === '5000-14999') result = result.filter(w => w.priceUsd >= 5000 && w.priceUsd < 15000);
    if (price === '15000+') result = result.filter(w => w.priceUsd >= 15000);

    if (sort === 'price-high') result = [...result].sort((a, b) => b.priceUsd - a.priceUsd);
    if (sort === 'price-low') result = [...result].sort((a, b) => a.priceUsd - b.priceUsd);
    if (sort === 'brand') result = [...result].sort((a, b) => a.brand.localeCompare(b.brand));

    return result;
  }, [brand, price, movement, boxPapersOnly, sort]);

  const activeCount = [brand !== 'All', price !== 'All', movement !== 'All', boxPapersOnly].filter(Boolean).length;
  const hasFilters = activeCount > 0;

  const resetFilters = () => {
    setBrand('All');
    setPrice('All');
    setMovement('All');
    setBoxPapersOnly(false);
    setSort('price-high');
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }}
      />
    <div className="page-enter min-h-screen bg-navy" onClickCapture={remember}>
      <Header />

      {/* Page header */}
      <div className="bg-navy pt-36 pb-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-4">

            <p className="text-2xs text-gold-dark tracking-ultra uppercase">
              {t('Piezas seleccionadas', 'Curated pieces')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-[0.95]">
            {t('Relojes de lujo', 'Luxury Watches')}{' '}
            <span className="block text-2xl md:text-4xl text-offwhite/70 mt-2 font-light">
              {t('de segunda mano en Ciudad de Panamá', 'in Panama City')}
            </span>
          </h1>
          <p className="text-offwhite/50 text-sm mt-4 max-w-xl leading-relaxed">
            {t(
              'Selección curada de relojes pre-owned: Rolex, Cartier, Omega, Longines, TAG Heuer, Tudor y más. Piezas autenticadas, tienda física en Ciudad de Panamá.',
              'Curated pre-owned selection: Rolex, Cartier, Omega, Longines, TAG Heuer, Tudor & more. Authenticated pieces, physical store in Panama City.'
            )}
          </p>
          <p className="text-offwhite/60 text-2xs tracking-wide-lg uppercase mt-3">
            {watches.filter(w => w.status === 'Available').length} {t('piezas disponibles', 'pieces available')}
          </p>
          <div className="mt-6">
            <Link href="/catalog" className="btn-outline inline-block">
              {t('Descargar catálogo (PDF y Excel)', 'Download catalog (PDF and Excel)')}
            </Link>
          </div>
        </div>
      </div>

      {/* Sticky filter bar */}
      {/* 88px clears the fixed header at its scrolled height — at 60px the
          header sat over the top of the filter boxes and swallowed clicks.
          The folded phone row has less padding to spare, so it starts at the header's full 97px. */}
      <div className="sticky top-[calc(97px+var(--promo-h,0px))] md:top-[88px] z-40 glass border-b max-h-[calc(100vh-110px-var(--promo-h,0px))] overflow-y-auto md:max-h-none md:overflow-visible">
        <div className="max-w-7xl mx-auto px-6 py-2 md:py-4">
          <div className="flex items-center justify-between gap-3 md:hidden">
            <button
              type="button"
              onClick={() => setShowFilters(v => !v)}
              aria-expanded={showFilters}
              aria-controls="watch-filters"
              className={`filter-chip ${showFilters || hasFilters ? 'active' : ''}`}
            >
              {showFilters ? t('Ocultar filtros', 'Hide filters') : t('Filtros y orden', 'Filter & sort')}
              {hasFilters ? ` (${activeCount})` : ''}
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite transition-colors py-2"
              >
                {t('Limpiar', 'Clear')}
              </button>
            )}
          </div>

          <div id="watch-filters" className={`${showFilters ? 'block mt-2' : 'hidden'} md:block md:mt-0`}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {/* Brand */}
              <div className={`filter-box ${brand !== 'All' ? 'active' : ''}`}>
                <span className="filter-box-label">{t('Marca', 'Brand')}</span>
                <span className="filter-box-value">
                  {brand === 'All' ? t('Todas', 'All') : brand}
                </span>
                <select
                  value={brand}
                  onChange={e => setBrand(e.target.value)}
                  aria-label={t('Marca', 'Brand')}
                  className="filter-box-native"
                >
                  <option value="All">{t('Todas', 'All')}</option>
                  {ALL_BRANDS.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              {/* Price */}
              <div className={`filter-box ${price !== 'All' ? 'active' : ''}`}>
                <span className="filter-box-label">{t('Precio', 'Price')}</span>
                <span className="filter-box-value">
                  {PRICE_OPTIONS.find(o => o.val === price)?.label(t)}
                </span>
                <select
                  value={price}
                  onChange={e => setPrice(e.target.value as PriceFilter)}
                  aria-label={t('Precio', 'Price')}
                  className="filter-box-native"
                >
                  {PRICE_OPTIONS.map(o => (
                    <option key={o.val} value={o.val}>{o.label(t)}</option>
                  ))}
                </select>
              </div>

              {/* Movement */}
              <div className={`filter-box ${movement !== 'All' ? 'active' : ''}`}>
                <span className="filter-box-label">{t('Movimiento', 'Movement')}</span>
                <span className="filter-box-value">
                  {MOVEMENT_OPTIONS.find(o => o.val === movement)?.label(t)}
                </span>
                <select
                  value={movement}
                  onChange={e => setMovement(e.target.value as MovementFilter)}
                  aria-label={t('Movimiento', 'Movement')}
                  className="filter-box-native"
                >
                  {MOVEMENT_OPTIONS.map(o => (
                    <option key={o.val} value={o.val}>{o.label(t)}</option>
                  ))}
                </select>
              </div>

              {/* Box + Papers */}
              <button
                type="button"
                onClick={() => setBoxPapersOnly(v => !v)}
                aria-pressed={boxPapersOnly}
                className={`filter-box filter-box-button ${boxPapersOnly ? 'active' : ''}`}
              >
                <span className="filter-box-label">{t('Caja + Papeles', 'Box + Papers')}</span>
                <span className={`filter-box-value ${boxPapersOnly ? 'text-gold' : ''}`}>
                  {boxPapersOnly ? t('Solo con caja + papeles', 'Box + papers only') : t('Todos', 'All')}
                </span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 mt-3">
              {/* Sort */}
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {([
                  { val: 'price-high', label: t('Mayor precio', 'Price ↓') },
                  { val: 'price-low', label: t('Menor precio', 'Price ↑') },
                  { val: 'brand', label: t('Marca', 'Brand') },
                ] as { val: SortOption; label: string }[]).map(({ val, label }) => (
                  <button
                    key={val}
                    onClick={() => setSort(val)}
                    className={`filter-chip ${sort === val ? 'active' : ''}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Reset */}
              {hasFilters && (
                <button
                  onClick={resetFilters}
                  className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite transition-colors hidden md:flex items-center gap-1 flex-shrink-0"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.2" />
                  </svg>
                  {t('Limpiar', 'Clear')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Collection grid */}
      <div className="max-w-7xl mx-auto px-6 py-16">
        {filtered.length === 0 ? (
          <div className="text-center py-32">
            <p className="font-display text-3xl text-offwhite/50 mb-4">
              {t('Sin resultados', 'No results')}
            </p>
            <p className="text-offwhite/50 text-sm mb-8">
              {t(
                'No se encontraron relojes con estos filtros.',
                'No watches match your filters.'
              )}
            </p>
            <button onClick={resetFilters} className="btn-outline">
              {t('Limpiar filtros', 'Clear filters')}
            </button>
          </div>
        ) : (
          <>
            <p className="text-2xs text-offwhite/50 tracking-wide uppercase mb-8">
              {filtered.length} {t('resultados', 'results')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {filtered.map((watch, i) => (
                // Every card stays in the page (search engines follow its link); phones just hide the ones not opened yet.
                <div key={watch.id} className={i < shown ? 'contents' : 'hidden md:contents'}>
                  <WatchCard watch={watch} priority={i < 3} />
                </div>
              ))}
            </div>
            {filtered.length > shown && (
              <button type="button" onClick={() => setOpened({ view, n: shown + PHONE_PAGE })} className="btn-outline md:hidden w-full justify-center text-center mt-8">
                {t('Ver más relojes', 'Show more watches')}
              </button>
            )}
          </>
        )}

        {/* Browse by brand — SSR-rendered internal links for crawlers + users */}
        <section className="mt-24 pt-12 border-t border-gold/10">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">
            {t('Explorar por marca', 'Browse by brand')}
          </p>
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-8">
            {t('Marcas en Ciudad de Panamá', 'Brands in Panama City')}
          </h2>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {ALL_BRANDS.map(b => (
              <Link
                key={b}
                href={`/watches/${brandToSlug(b)}`}
                className="text-offwhite/70 hover:text-gold transition-colors text-sm"
              >
                {b}
              </Link>
            ))}
          </div>
        </section>
      </div>

      <Footer />
      <WhatsAppFloat />
      <CookieBanner />
    </div>
    </>
  );
}

export default function Collection() {
  return (
    <LanguageProvider>
      <CompareProvider>
        <CollectionContent />
        <CompareTray />
      </CompareProvider>
    </LanguageProvider>
  );
}
