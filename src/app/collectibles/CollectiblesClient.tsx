'use client';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import PageFaq from '@/components/PageFaq';
import { COLLECTIBLES_FAQ } from '@/data/page-faqs';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import CollectibleCard from '@/components/CollectibleCard';
import { listedCollectibles } from '@/data/collectibles';
import { absolute } from '@/lib/schema';
import { CATEGORY_PLURAL, NO_FILTERS, applyFilters, collectibleTitle, filterOptions, graderLabel, type CollectibleCategory, type CollectibleFilters } from '@/lib/collectible-catalog';
import { MATERIAL_LABEL, type MaterialGroup, type PriceBand } from '@/lib/jewelry-catalog';

type SortOption = 'price-high' | 'price-low' | 'title';
type T = (es: string, en: string) => string;

const PRICE_OPTIONS: { val: PriceBand; label: (t: T) => string }[] = [
  { val: 'All', label: (t) => t('Todos', 'All') },
  { val: 'under500', label: () => '< $500' },
  { val: '500-1499', label: () => '$500–$1.5K' },
  { val: '1500-4999', label: () => '$1.5K–$5K' },
  { val: '5000+', label: () => '$5K+' },
];

const OPTIONS = filterOptions(listedCollectibles);

const collectionSchema = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Panama Treasures — Coins, Banknotes and Medals',
  url: absolute('/collectibles'),
  numberOfItems: listedCollectibles.length,
  itemListElement: listedCollectibles.map((p, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    item: {
      '@type': 'Product',
      name: collectibleTitle(p, 'en'),
      sku: p.id,
      image: absolute(p.image),
      offers: {
        '@type': 'Offer',
        price: p.priceUsd.toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: absolute(`/collectibles/${p.slug}`),
        seller: { '@type': 'Organization', name: 'Panama Treasures' },
      },
      url: absolute(`/collectibles/${p.slug}`),
    },
  })),
};

function CollectiblesContent() {
  const { t, lang } = useLanguage();
  const [f, setF] = useState<CollectibleFilters>(NO_FILTERS);
  const set = (patch: Partial<CollectibleFilters>) => setF((prev) => ({ ...prev, ...patch }));
  const { category, price, material, grader } = f;
  const [sort, setSort] = useState<SortOption>('price-high');

  const filtered = useMemo(() => {
    let r = applyFilters(listedCollectibles, f);
    if (sort === 'price-high') r = [...r].sort((a, b) => b.priceUsd - a.priceUsd);
    if (sort === 'price-low') r = [...r].sort((a, b) => a.priceUsd - b.priceUsd);
    if (sort === 'title') r = [...r].sort((a, b) => collectibleTitle(a, lang).localeCompare(collectibleTitle(b, lang), lang));
    return r;
  }, [f, sort, lang]);

  const hasFilters = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const reset = () => { setF(NO_FILTERS); setSort('price-high'); };
  const empty = listedCollectibles.length === 0;

  return (
    <>
      {!empty && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }} />}
      <div className="page-enter min-h-screen bg-navy">
        <Header />
        <div className="bg-navy pt-36 pb-16 px-6">
          <div className="max-w-7xl mx-auto">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-4">{t('Tercer catálogo', 'Third catalog')}</p>
            <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-[0.95]">
              {t('Coleccionables', 'Collectibles')}
              <span className="block text-2xl md:text-4xl text-offwhite/70 mt-2 font-light">{t('en Ciudad de Panamá', 'in Panama City')}</span>
            </h1>
            <p className="text-offwhite/50 text-sm mt-4 max-w-xl leading-relaxed">
              {t(
                'Monedas, billetes y medallas de Panama Treasures. Los precios están en USD.',
                'Coins, banknotes and medals from Panama Treasures. Prices are in USD.'
              )}
            </p>
            {!empty && (
              <p className="text-offwhite/60 text-2xs tracking-wide-lg uppercase mt-3">
                {listedCollectibles.length} {t('piezas disponibles', 'pieces available')}
              </p>
            )}
            <div className="mt-6 flex flex-wrap gap-4">
              <Link href="/collection" className="text-2xs text-gold tracking-wide-lg uppercase self-center hover:text-offwhite transition-colors">
                {t('Ver relojes →', 'See watches →')}
              </Link>
            </div>
          </div>
        </div>

        {empty ? (
          // A static placeholder until the first collectible is published: it goes away by itself.
          <div className="max-w-7xl mx-auto px-6 pb-32">
            <div className="border border-gold/30 bg-gold/5 px-6 py-10 max-w-3xl" role="status">
              <p className="text-2xs text-gold tracking-ultra uppercase mb-3">{t('Próximamente', 'Coming soon')}</p>
              <p className="font-display text-3xl md:text-4xl text-offwhite font-light mb-3">{t('Nuevo inventario muy pronto', 'New inventory coming soon')}</p>
              <p className="text-offwhite/60 text-sm leading-relaxed">
                {t(
                  'Estamos digitalizando nuestra colección de monedas, billetes y medallas. Visítenos en Vía Porras en Ciudad de Panamá o escríbanos por WhatsApp.',
                  'We are digitizing our collection of coins, banknotes and medals. Visit us on Vía Porras in Panama City or write to us on WhatsApp.'
                )}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="sticky top-[calc(88px+var(--promo-h,0px))] z-40 glass border-b max-h-[calc(100vh-110px)] overflow-y-auto">
              <div className="max-w-7xl mx-auto px-6 py-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className={`filter-box ${category !== 'All' ? 'active' : ''}`}>
                    <span className="filter-box-label">{t('Tipo', 'Type')}</span>
                    <span className="filter-box-value">{category === 'All' ? t('Todos', 'All') : CATEGORY_PLURAL[lang][category]}</span>
                    <select value={category} onChange={(e) => set({ category: e.target.value as 'All' | CollectibleCategory })} aria-label={t('Tipo', 'Type')} className="filter-box-native">
                      <option value="All">{t('Todos', 'All')}</option>
                      {OPTIONS.categories.map((c) => (
                        <option key={c} value={c}>{CATEGORY_PLURAL[lang][c]}</option>
                      ))}
                    </select>
                  </div>
                  <div className={`filter-box ${price !== 'All' ? 'active' : ''}`}>
                    <span className="filter-box-label">{t('Precio', 'Price')}</span>
                    <span className="filter-box-value">{PRICE_OPTIONS.find((o) => o.val === price)?.label(t)}</span>
                    <select value={price} onChange={(e) => set({ price: e.target.value as PriceBand })} aria-label={t('Precio', 'Price')} className="filter-box-native">
                      {PRICE_OPTIONS.map((o) => (
                        <option key={o.val} value={o.val}>{o.label(t)}</option>
                      ))}
                    </select>
                  </div>
                  {OPTIONS.materials.length > 0 && (
                    <div className={`filter-box ${material !== 'All' ? 'active' : ''}`}>
                      <span className="filter-box-label">{t('Tipo de metal', 'Metal type')}</span>
                      <span className="filter-box-value">{material === 'All' ? t('Todos', 'All') : MATERIAL_LABEL[lang][material]}</span>
                      <select value={material} onChange={(e) => set({ material: e.target.value as 'All' | MaterialGroup })} aria-label={t('Tipo de metal', 'Metal type')} className="filter-box-native">
                        <option value="All">{t('Todos', 'All')}</option>
                        {OPTIONS.materials.map((g) => (
                          <option key={g} value={g}>{MATERIAL_LABEL[lang][g]}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className={`filter-box ${grader !== 'All' ? 'active' : ''}`}>
                    <span className="filter-box-label">{t('Certificadora', 'Grading company')}</span>
                    <span className="filter-box-value">{grader === 'All' ? t('Todas', 'All') : graderLabel(grader, lang)}</span>
                    <select value={grader} onChange={(e) => set({ grader: e.target.value })} aria-label={t('Certificadora', 'Grading company')} className="filter-box-native">
                      <option value="All">{t('Todas', 'All')}</option>
                      {OPTIONS.graders.map((g) => (
                        <option key={g} value={g}>{graderLabel(g, lang)}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 mt-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {([
                      { val: 'price-high', label: t('Mayor precio', 'Price ↓') },
                      { val: 'price-low', label: t('Menor precio', 'Price ↑') },
                      { val: 'title', label: t('Nombre', 'Name') },
                    ] as { val: SortOption; label: string }[]).map(({ val, label }) => (
                      <button key={val} onClick={() => setSort(val)} className={`filter-chip ${sort === val ? 'active' : ''}`}>{label}</button>
                    ))}
                  </div>
                  {hasFilters && (
                    <button onClick={reset} className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite transition-colors flex-shrink-0">
                      {t('Limpiar', 'Clear')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="max-w-7xl mx-auto px-6 py-16">
              {filtered.length === 0 ? (
                <div className="text-center py-32">
                  <p className="font-display text-3xl text-offwhite/50 mb-4">{t('Sin resultados', 'No results')}</p>
                  <p className="text-offwhite/50 text-sm mb-8">{t('No se encontraron piezas con estos filtros.', 'No pieces match your filters.')}</p>
                  <button onClick={reset} className="btn-outline">{t('Limpiar filtros', 'Clear filters')}</button>
                </div>
              ) : (
                <>
                  <p className="text-2xs text-offwhite/50 tracking-wide uppercase mb-8">{filtered.length} {t('resultados', 'results')}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                    {filtered.map((p, i) => (
                      <CollectibleCard key={p.id} piece={p} priority={i < 3} />
                    ))}
                  </div>
                </>
              )}
            </div>
          </>
        )}

        <PageFaq items={COLLECTIBLES_FAQ} />
        <Footer />
        <WhatsAppFloat />
        <CookieBanner />
      </div>
    </>
  );
}

export default function CollectiblesClient() {
  return (
    <LanguageProvider>
      <CollectiblesContent />
    </LanguageProvider>
  );
}
