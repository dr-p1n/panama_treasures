'use client';
// The qualitative filters of the jewelry and gems catalog that go beyond type, price and material: purity, gemstone, stone weight,
// weight in grams and brand/designer. Used by the gallery and by the catalog sheet, so both filter the same way. Each one is offered
// only when some listed piece has the value (src/lib/jewelry-catalog.ts: filterOptions), so no choice is ever empty.
import React from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { MATERIAL_GROUPS, MATERIAL_LABEL, STONE_LABEL, materialGroup, type CaratBand, type GramBand, type JewelryFilters, type JewelryPiece, type MaterialGroup, type PriceBand, type StoneType, type filterOptions } from '@/lib/jewelry-catalog';

export const CARAT_OPTIONS: { val: CaratBand; label: string }[] = [
  { val: 'under0.5', label: '< 0.5 ct' }, { val: '0.5-0.99', label: '0.5–0.99 ct' }, { val: '1-1.99', label: '1–1.99 ct' }, { val: '2+', label: '2 ct +' },
];
export const GRAM_OPTIONS: { val: GramBand; label: string }[] = [
  { val: 'under5', label: '< 5 g' }, { val: '5-14.9', label: '5–15 g' }, { val: '15-29.9', label: '15–30 g' }, { val: '30+', label: '30 g +' },
];

/** One labelled drop-down, in the same box style as the other filters. */
export function FilterSelect({ label, value, shown, onChange, children }: { label: string; value: string; shown: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <div className={`filter-box ${value !== 'All' ? 'active' : ''}`}>
      <span className="filter-box-label">{label}</span>
      <span className="filter-box-value">{shown}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="filter-box-native">{children}</select>
    </div>
  );
}

export const hasExtraFilters = (o: ReturnType<typeof filterOptions>): boolean => o.purities.length > 0 || o.stones.length > 0 || o.carats || o.grams || o.brands.length > 0;
export const extraFiltersActive = (f: JewelryFilters): number => [f.purity, f.stone, f.carats, f.grams, f.brand].filter((v) => v !== 'All').length;

export default function ExtraFilterBoxes({ f, set, options }: { f: JewelryFilters; set: (patch: Partial<JewelryFilters>) => void; options: ReturnType<typeof filterOptions> }) {
  const { t, lang } = useLanguage();
  const all = t('Todas', 'All');
  const allM = t('Todos', 'All');
  return (
    <>
      {options.purities.length > 0 && (
        <FilterSelect label={t('Pureza del metal', 'Metal purity')} value={f.purity} shown={f.purity === 'All' ? all : f.purity} onChange={(v) => set({ purity: v })}>
          <option value="All">{all}</option>
          {options.purities.map((x) => <option key={x} value={x}>{x}</option>)}
        </FilterSelect>
      )}
      {options.stones.length > 0 && (
        <FilterSelect label={t('Piedra preciosa', 'Gemstone')} value={f.stone} shown={f.stone === 'All' ? all : STONE_LABEL[lang][f.stone]} onChange={(v) => set({ stone: v as 'All' | StoneType })}>
          <option value="All">{all}</option>
          {options.stones.map((k) => <option key={k} value={k}>{STONE_LABEL[lang][k]}</option>)}
        </FilterSelect>
      )}
      {options.carats && (
        <FilterSelect label={t('Peso de la piedra', 'Stone weight')} value={f.carats} shown={f.carats === 'All' ? allM : CARAT_OPTIONS.find((o) => o.val === f.carats)?.label ?? ''} onChange={(v) => set({ carats: v as CaratBand })}>
          <option value="All">{allM}</option>
          {CARAT_OPTIONS.map((o) => <option key={o.val} value={o.val}>{o.label}</option>)}
        </FilterSelect>
      )}
      {options.grams && (
        <FilterSelect label={t('Peso en gramos', 'Weight in grams')} value={f.grams} shown={f.grams === 'All' ? allM : GRAM_OPTIONS.find((o) => o.val === f.grams)?.label ?? ''} onChange={(v) => set({ grams: v as GramBand })}>
          <option value="All">{allM}</option>
          {GRAM_OPTIONS.map((o) => <option key={o.val} value={o.val}>{o.label}</option>)}
        </FilterSelect>
      )}
      {options.brands.length > 0 && (
        <FilterSelect label={t('Marca / diseñador', 'Brand / designer')} value={f.brand} shown={f.brand === 'All' ? all : f.brand} onChange={(v) => set({ brand: v })}>
          <option value="All">{all}</option>
          {options.brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </FilterSelect>
      )}
    </>
  );
}

const PRICE_CHOICES: { val: PriceBand; label: string }[] = [
  { val: 'under500', label: '< $500' }, { val: '500-1499', label: '$500–$1.5K' }, { val: '1500-4999', label: '$1.5K–$5K' }, { val: '5000+', label: '$5K+' },
];

/** Price and metal type, for the catalog sheet (the gallery draws its own). */
export function BasicFilterBoxes({ f, set, pieces }: { f: JewelryFilters; set: (patch: Partial<JewelryFilters>) => void; pieces: JewelryPiece[] }) {
  const { t, lang } = useLanguage();
  const metals = MATERIAL_GROUPS.filter((g) => pieces.some((p) => materialGroup(p.material) === g));
  return (
    <>
      <FilterSelect label={t('Precio', 'Price')} value={f.price} shown={f.price === 'All' ? t('Todos', 'All') : PRICE_CHOICES.find((o) => o.val === f.price)?.label ?? ''} onChange={(v) => set({ price: v as PriceBand })}>
        <option value="All">{t('Todos', 'All')}</option>
        {PRICE_CHOICES.map((o) => <option key={o.val} value={o.val}>{o.label}</option>)}
      </FilterSelect>
      {metals.length > 0 && (
        <FilterSelect label={t('Tipo de metal', 'Metal type')} value={f.material} shown={f.material === 'All' ? t('Todos', 'All') : MATERIAL_LABEL[lang][f.material]} onChange={(v) => set({ material: v as 'All' | MaterialGroup })}>
          <option value="All">{t('Todos', 'All')}</option>
          {metals.map((g) => <option key={g} value={g}>{MATERIAL_LABEL[lang][g]}</option>)}
        </FilterSelect>
      )}
    </>
  );
}
