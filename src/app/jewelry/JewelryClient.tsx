'use client';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { JewelryCompareProvider } from '@/context/JewelryCompareContext';
import JewelryCompareTray from '@/components/JewelryCompareTray';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import PageFaq from '@/components/PageFaq';
import { JEWELRY_FAQ } from '@/data/page-faqs';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import JewelryCard from '@/components/JewelryCard';
import { listedJewelry } from '@/data/jewelry';
import { absolute } from '@/lib/schema';
import ExtraFilterBoxes, { extraFiltersActive, hasExtraFilters } from '@/components/JewelryFilterBoxes';
import { CATEGORIES, CATEGORY_PLURAL, MATERIAL_GROUPS, MATERIAL_LABEL, NO_FILTERS, applyFilters, filterOptions, jewelryTitle, materialGroup, type JewelryCategory, type JewelryFilters, type MaterialGroup, type PriceBand } from '@/lib/jewelry-catalog';

type SortOption = 'price-high' | 'price-low' | 'title';
type T = (es: string, en: string) => string;

const PRICE_OPTIONS: { val: PriceBand; label: (t: T) => string }[] = [
  { val: 'All', label: (t) => t('Todos', 'All') },
  { val: 'under500', label: () => '< $500' },
  { val: '500-1499', label: () => '$500–$1.5K' },
  { val: '1500-4999', label: () => '$1.5K–$5K' },
  { val: '5000+', label: () => '$5K+' },
];

// Purity, stone, carats, weight and brand are read from what the shop wrote; a filter is offered only when some listed piece has the value.
const OPTIONS = filterOptions(listedJewelry);

const PRESENT = CATEGORIES.filter((c) => listedJewelry.some((p) => p.category === c));
// Only the material families some listed piece has, so the filter never offers an empty choice (and is hidden when no piece names a material).
const PRESENT_MATERIALS = MATERIAL_GROUPS.filter((g) => listedJewelry.some((p) => materialGroup(p.material) === g));

const collectionSchema = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Panama Treasures — Jewelry and Gems',
  url: absolute('/jewelry'),
  numberOfItems: listedJewelry.length,
  itemListElement: listedJewelry.map((p, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    item: {
      '@type': 'Product',
      name: jewelryTitle(p, 'en'),
      sku: p.id,
      ...(p.image ? { image: absolute(p.image) } : {}),
      offers: {
        '@type': 'Offer',
        price: p.priceUsd.toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: absolute(`/jewelry/${p.slug}`),
        seller: { '@type': 'Organization', name: 'Panama Treasures' },
      },
      url: absolute(`/jewelry/${p.slug}`),
    },
  })),
};

function JewelryContent() {
  const { t, lang } = useLanguage();
  const [f, setF] = useState<JewelryFilters>(NO_FILTERS);
  const set = (patch: Partial<JewelryFilters>) => setF((prev) => ({ ...prev, ...patch }));
  const { category, price, material, certOnly } = f;
  const setCategory = (v: 'All' | JewelryCategory) => set({ category: v });
  const setPrice = (v: PriceBand) => set({ price: v });
  const setMaterial = (v: 'All' | MaterialGroup) => set({ material: v });
  const setCertOnly = (fn: (v: boolean) => boolean) => set({ certOnly: fn(f.certOnly) });
  const [more, setMore] = useState(false);
  const [sort, setSort] = useState<SortOption>('price-high');

  const filtered = useMemo(() => {
    let r = applyFilters(listedJewelry, f);
    if (sort === 'price-high') r = [...r].sort((a, b) => b.priceUsd - a.priceUsd);
    if (sort === 'price-low') r = [...r].sort((a, b) => a.priceUsd - b.priceUsd);
    if (sort === 'title') r = [...r].sort((a, b) => jewelryTitle(a, lang).localeCompare(jewelryTitle(b, lang), lang));
    return r;
  }, [f, sort, lang]);

  const extraActive = extraFiltersActive(f);
  const hasFilters = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const hasExtras = hasExtraFilters(OPTIONS);
  const reset = () => { setF(NO_FILTERS); setSort('price-high'); };
  const empty = listedJewelry.length === 0;

  return (
    <>
      {!empty && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }} />}
      <div className="page-enter min-h-screen bg-navy">
        <Header />
        <div className="bg-navy pt-36 pb-16 px-6">
          <div className="max-w-7xl mx-auto">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-4">{t('Segundo catálogo', 'Second catalog')}</p>
            <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-[0.95]">
              {t('Joyas de oro y piedras preciosas', 'Jewelry and Gems')}{' '}
              <span className="block text-2xl md:text-4xl text-offwhite/70 mt-2 font-light">{t('en Ciudad de Panamá', 'in Panama City')}</span>
            </h1>
            <p className="text-offwhite/50 text-sm mt-4 max-w-xl leading-relaxed">
              {t(
                'Anillos, collares, pulseras y piedras sueltas de Panama Treasures. Los precios están en USD; confirme siempre con la tienda.',
                'Rings, necklaces, bracelets and loose stones from Panama Treasures. Prices are in USD; always confirm with the shop.'
              )}
            </p>
            {!empty && (
              <p className="text-offwhite/60 text-2xs tracking-wide-lg uppercase mt-3">
                {listedJewelry.length} {t('piezas disponibles', 'pieces available')}
              </p>
            )}
            <div className="mt-6 flex flex-wrap gap-4">
              {!empty && (
                <Link href="/jewelry/catalog" className="btn-outline inline-block">
                  {t('Descargar catálogo (PDF y Excel)', 'Download catalog (PDF and Excel)')}
                </Link>
              )}
              <Link href="/collection" className="text-2xs text-gold tracking-wide-lg uppercase self-center hover:text-offwhite transition-colors">
                {t('Ver relojes →', 'See watches →')}
              </Link>
            </div>
          </div>
        </div>

        {empty ? (
          // A static placeholder (no animation, nothing to dismiss) until the first jewelry or gem is published: it goes away by itself.
          <div className="max-w-7xl mx-auto px-6 pb-32">
            <div className="border border-gold/30 bg-gold/5 px-6 py-10 max-w-3xl" role="status">
              <p className="text-2xs text-gold tracking-ultra uppercase mb-3">{t('Próximamente', 'Coming soon')}</p>
              <p className="font-display text-3xl md:text-4xl text-offwhite font-light mb-3">{t('Nuevo inventario muy pronto', 'New inventory coming soon')}</p>
              <p className="text-offwhite/60 text-sm leading-relaxed">
                {t(
                  'Estamos preparando nuestra colección de joyas y gemas. Mientras tanto, visítenos en Ciudad de Panamá o escríbanos por WhatsApp.',
                  'We are preparing our jewelry and gems collection. Meanwhile, visit us in Panama City or write to us on WhatsApp.'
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
                    <select value={category} onChange={(e) => setCategory(e.target.value as 'All' | JewelryCategory)} aria-label={t('Tipo', 'Type')} className="filter-box-native">
                      <option value="All">{t('Todos', 'All')}</option>
                      {PRESENT.map((c) => (
                        <option key={c} value={c}>{CATEGORY_PLURAL[lang][c]}</option>
                      ))}
                    </select>
                  </div>
                  <div className={`filter-box ${price !== 'All' ? 'active' : ''}`}>
                    <span className="filter-box-label">{t('Precio', 'Price')}</span>
                    <span className="filter-box-value">{PRICE_OPTIONS.find((o) => o.val === price)?.label(t)}</span>
                    <select value={price} onChange={(e) => setPrice(e.target.value as PriceBand)} aria-label={t('Precio', 'Price')} className="filter-box-native">
                      {PRICE_OPTIONS.map((o) => (
                        <option key={o.val} value={o.val}>{o.label(t)}</option>
                      ))}
                    </select>
                  </div>
                  {PRESENT_MATERIALS.length > 0 && (
                    <div className={`filter-box ${material !== 'All' ? 'active' : ''}`}>
                      <span className="filter-box-label">{t('Tipo de metal', 'Metal type')}</span>
                      <span className="filter-box-value">{material === 'All' ? t('Todos', 'All') : MATERIAL_LABEL[lang][material]}</span>
                      <select value={material} onChange={(e) => setMaterial(e.target.value as 'All' | MaterialGroup)} aria-label={t('Tipo de metal', 'Metal type')} className="filter-box-native">
                        <option value="All">{t('Todos', 'All')}</option>
                        {PRESENT_MATERIALS.map((g) => (
                          <option key={g} value={g}>{MATERIAL_LABEL[lang][g]}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button type="button" onClick={() => setCertOnly((v) => !v)} aria-pressed={certOnly} className={`filter-box filter-box-button ${certOnly ? 'active' : ''}`}>
                    <span className="filter-box-label">{t('Certificado', 'Certificate')}</span>
                    <span className={`filter-box-value ${certOnly ? 'text-gold' : ''}`}>{certOnly ? t('Solo con certificado', 'Certified only') : t('Todos', 'All')}</span>
                  </button>
                </div>
                {more && hasExtras && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                    <ExtraFilterBoxes f={f} set={set} options={OPTIONS} />
                  </div>
                )}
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
                  {hasExtras && (
                    <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="text-2xs text-gold tracking-wide uppercase hover:text-offwhite transition-colors flex-shrink-0">
                      {more ? t('Menos filtros', 'Fewer filters') : t('Más filtros', 'More filters')}{extraActive > 0 ? ` (${extraActive})` : ''}
                    </button>
                  )}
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
                      <JewelryCard key={p.id} piece={p} priority={i < 3} />
                    ))}
                  </div>
                </>
              )}
            </div>
          </>
        )}

        <PageFaq items={JEWELRY_FAQ} />
        <Footer />
        <WhatsAppFloat />
        <CookieBanner />
      </div>
    </>
  );
}

export default function JewelryClient() {
  return (
    <LanguageProvider>
      <JewelryCompareProvider>
        <JewelryContent />
        <JewelryCompareTray />
      </JewelryCompareProvider>
    </LanguageProvider>
  );
}
