'use client';
import React, { useState, useMemo } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import { watches } from '@/data/watches';

// Top 8 brands shown as chips. Everything else goes into a secondary dropdown.
const CHIP_BRANDS = ['Rolex', 'Cartier', 'Omega', 'Longines', 'TAG Heuer', 'Tudor', 'Tissot'] as const;
const ALL_BRANDS = Array.from(new Set(watches.map(w => w.brand))).sort();
const SECONDARY_BRANDS = ALL_BRANDS.filter(b => !CHIP_BRANDS.includes(b as typeof CHIP_BRANDS[number]));

type BrandFilter = 'All' | string;
type PriceFilter = 'All' | 'under500' | '500-1499' | '1500-4999' | '5000-14999' | '15000+';
type MovementFilter = 'All' | 'Automatic' | 'Quartz' | 'Mechanic';
type SortOption = 'price-high' | 'price-low' | 'brand';

const availableWatches = watches.filter(w => w.status === 'Available');

const sharedShippingDetails = {
  '@type': 'OfferShippingDetails',
  shippingRate: { '@type': 'MonetaryAmount', value: '0', currency: 'USD' },
  shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'WW' },
  deliveryTime: {
    '@type': 'ShippingDeliveryTime',
    handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' },
    transitTime: { '@type': 'QuantitativeValue', minValue: 3, maxValue: 10, unitCode: 'DAY' },
  },
};

const sharedReturnPolicy = {
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'WW',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: 7,
  returnMethod: 'https://schema.org/ReturnByMail',
  returnFees: 'https://schema.org/OriginalShippingFees',
};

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
      brand: { '@type': 'Brand', name: w.brand },
      sku: w.id,
      description: w.descriptionEn || `${w.brand} ${w.model} ref. ${w.reference}. Pre-owned luxury watch available at Panama Treasures, Panama City. International shipping.`,
      image: w.images[0],
      offers: {
        '@type': 'Offer',
        price: w.priceUsd.toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: `https://panamatreasures.com/product/${w.slug}`,
        seller: { '@type': 'Organization', name: 'Panama Treasures' },
        shippingDetails: sharedShippingDetails,
        hasMerchantReturnPolicy: sharedReturnPolicy,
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

  const hasFilters = brand !== 'All' || price !== 'All' || movement !== 'All' || boxPapersOnly;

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
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Page header */}
      <div className="bg-navy pt-36 pb-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-4">

            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Piezas seleccionadas', 'Curated pieces')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light">
            {t('Colección', 'Collection')}
          </h1>
          <p className="text-offwhite/40 text-sm mt-3">
            {watches.filter(w => w.status === 'Available').length} {t('piezas disponibles', 'pieces available')}
          </p>
        </div>
      </div>

      {/* Sticky filter bar */}
      <div className="sticky top-[60px] z-40 bg-navy-mid/95 backdrop-blur-sm border-b border-gold/10 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 overflow-x-auto">
          <div className="flex items-center gap-3 min-w-max">
            {/* Brand chips */}
            <div className="flex items-center gap-1.5 border-r border-gold/10 pr-3">
              <button
                onClick={() => setBrand('All')}
                className={`filter-chip ${brand === 'All' ? 'active' : ''}`}
              >
                {t('Todos', 'All')}
              </button>
              {CHIP_BRANDS.map(b => (
                <button
                  key={b}
                  onClick={() => setBrand(b)}
                  className={`filter-chip ${brand === b ? 'active' : ''}`}
                >
                  {b}
                </button>
              ))}
              {/* More brands dropdown */}
              <select
                value={SECONDARY_BRANDS.includes(brand) ? brand : ''}
                onChange={e => setBrand(e.target.value || 'All')}
                className={`filter-chip bg-navy-mid border-gold/20 ${SECONDARY_BRANDS.includes(brand) ? 'active' : ''}`}
                aria-label={t('Más marcas', 'More brands')}
              >
                <option value="">{t('Más marcas…', 'More brands…')}</option>
                {SECONDARY_BRANDS.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            {/* Price */}
            <div className="flex items-center gap-1.5 border-r border-gold/10 pr-3">
              {([
                { val: 'All', label: t('Precio', 'Price') },
                { val: 'under500', label: '< $500' },
                { val: '500-1499', label: '$500–$1.5K' },
                { val: '1500-4999', label: '$1.5K–$5K' },
                { val: '5000-14999', label: '$5K–$15K' },
                { val: '15000+', label: '$15K+' },
              ] as { val: PriceFilter; label: string }[]).map(({ val, label }) => (
                <button
                  key={val}
                  onClick={() => setPrice(val)}
                  className={`filter-chip ${price === val ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Movement */}
            <div className="flex items-center gap-1.5 border-r border-gold/10 pr-3">
              {([
                { val: 'All', label: t('Movimiento', 'Movement') },
                { val: 'Automatic', label: t('Automático', 'Automatic') },
                { val: 'Quartz', label: t('Cuarzo', 'Quartz') },
                { val: 'Mechanic', label: t('Mecánico', 'Mechanic') },
              ] as { val: MovementFilter; label: string }[]).map(({ val, label }) => (
                <button
                  key={val}
                  onClick={() => setMovement(val)}
                  className={`filter-chip ${movement === val ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Box + Papers toggle */}
            <div className="flex items-center gap-1.5 border-r border-gold/10 pr-3">
              <button
                onClick={() => setBoxPapersOnly(v => !v)}
                className={`filter-chip ${boxPapersOnly ? 'active' : ''}`}
              >
                {t('Caja + papeles', 'Box + papers')}
              </button>
            </div>

            {/* Sort */}
            <div className="flex items-center gap-1.5">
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
                className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite transition-colors ml-2 flex items-center gap-1"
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
                <WatchCard key={watch.id} watch={watch} priority={i < 3} />
              ))}
            </div>
          </>
        )}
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
      <CollectionContent />
    </LanguageProvider>
  );
}
