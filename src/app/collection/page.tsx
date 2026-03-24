'use client';
import React, { useState, useMemo } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import { watches } from '@/data/watches';

type BrandFilter = 'All' | 'Rolex' | 'Omega' | 'Patek Philippe' | 'Cartier' | 'Tudor';
type CategoryFilter = 'All' | 'Sport' | 'Dress' | 'Vintage' | 'Complication';
type PriceFilter = 'All' | 'under5k' | '5k-10k' | '10k-25k' | '25k+';
type ConditionFilter = 'All' | 'Mint' | 'Excellent' | 'Good';
type SortOption = 'newest' | 'price-high' | 'price-low';

function CollectionContent() {
  const { t } = useLanguage();
  const [brand, setBrand] = useState<BrandFilter>('All');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [price, setPrice] = useState<PriceFilter>('All');
  const [condition, setCondition] = useState<ConditionFilter>('All');
  const [sort, setSort] = useState<SortOption>('newest');

  const filtered = useMemo(() => {
    let result = watches.filter(w => w.status === 'Available');

    if (brand !== 'All') result = result.filter(w => w.brand === brand);
    if (category !== 'All') result = result.filter(w => w.category === category);
    if (condition !== 'All') result = result.filter(w => w.condition === condition);
    if (price === 'under5k') result = result.filter(w => w.priceUsd < 5000);
    if (price === '5k-10k') result = result.filter(w => w.priceUsd >= 5000 && w.priceUsd < 10000);
    if (price === '10k-25k') result = result.filter(w => w.priceUsd >= 10000 && w.priceUsd < 25000);
    if (price === '25k+') result = result.filter(w => w.priceUsd >= 25000);

    if (sort === 'newest') result = [...result].sort((a, b) => b.year - a.year);
    if (sort === 'price-high') result = [...result].sort((a, b) => b.priceUsd - a.priceUsd);
    if (sort === 'price-low') result = [...result].sort((a, b) => a.priceUsd - b.priceUsd);

    return result;
  }, [brand, category, price, condition, sort]);

  const hasFilters = brand !== 'All' || category !== 'All' || price !== 'All' || condition !== 'All';

  const resetFilters = () => {
    setBrand('All');
    setCategory('All');
    setPrice('All');
    setCondition('All');
    setSort('newest');
  };

  return (
    <div className="page-enter min-h-screen bg-offwhite">
      <Header />

      {/* Page header */}
      <div className="bg-navy pt-36 pb-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-4">
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Panama Treasure', 'Panama Treasure')}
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
      <div className="sticky top-[60px] z-40 bg-white/95 backdrop-blur-sm border-b border-offwhite-dark shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 overflow-x-auto">
          <div className="flex items-center gap-3 min-w-max">
            {/* Brand */}
            <div className="flex items-center gap-1.5 border-r border-offwhite-dark pr-3">
              {(['All', 'Rolex', 'Omega', 'Patek Philippe', 'Cartier', 'Tudor'] as BrandFilter[]).map(b => (
                <button
                  key={b}
                  onClick={() => setBrand(b)}
                  className={`filter-chip ${brand === b ? 'active' : ''}`}
                >
                  {b === 'All' ? t('Todos', 'All') : b}
                </button>
              ))}
            </div>

            {/* Category */}
            <div className="flex items-center gap-1.5 border-r border-offwhite-dark pr-3">
              {(['All', 'Sport', 'Dress', 'Vintage', 'Complication'] as CategoryFilter[]).map(c => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`filter-chip ${category === c ? 'active' : ''}`}
                >
                  {c === 'All' ? t('Categoría', 'Category') :
                   c === 'Sport' ? t('Deporte', 'Sport') :
                   c === 'Dress' ? t('Vestir', 'Dress') :
                   c === 'Vintage' ? t('Vintage', 'Vintage') : t('Complicación', 'Complication')}
                </button>
              ))}
            </div>

            {/* Price */}
            <div className="flex items-center gap-1.5 border-r border-offwhite-dark pr-3">
              {([
                { val: 'All', label: t('Precio', 'Price') },
                { val: 'under5k', label: '< $5K' },
                { val: '5k-10k', label: '$5K–$10K' },
                { val: '10k-25k', label: '$10K–$25K' },
                { val: '25k+', label: '$25K+' },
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

            {/* Condition */}
            <div className="flex items-center gap-1.5 border-r border-offwhite-dark pr-3">
              {([
                { val: 'All', label: t('Estado', 'Condition') },
                { val: 'Mint', label: 'Mint' },
                { val: 'Excellent', label: t('Excelente', 'Excellent') },
                { val: 'Good', label: t('Bueno', 'Good') },
              ] as { val: ConditionFilter; label: string }[]).map(({ val, label }) => (
                <button
                  key={val}
                  onClick={() => setCondition(val)}
                  className={`filter-chip ${condition === val ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Sort */}
            <div className="flex items-center gap-1.5">
              {([
                { val: 'newest', label: t('Más recientes', 'Newest') },
                { val: 'price-high', label: t('Mayor precio', 'Price ↓') },
                { val: 'price-low', label: t('Menor precio', 'Price ↑') },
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
                className="text-2xs text-charcoal-muted tracking-wide uppercase hover:text-navy transition-colors ml-2 flex items-center gap-1"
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
            <p className="font-display text-3xl text-charcoal-muted mb-4">
              {t('Sin resultados', 'No results')}
            </p>
            <p className="text-charcoal-muted text-sm mb-8">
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
            <p className="text-2xs text-charcoal-muted tracking-wide uppercase mb-8">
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
  );
}

export default function Collection() {
  return (
    <LanguageProvider>
      <CollectionContent />
    </LanguageProvider>
  );
}