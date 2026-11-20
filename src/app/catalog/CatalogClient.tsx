'use client';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';
import { formatPrice } from '@/data/watches';
import { catalogCsv, catalogFileName } from '@/lib/catalog-export';

export interface CatalogPieceView {
  id: string;
  slug: string;
  brand: string;
  model: string;
  reference: string;
  year: number | null;
  condition: 'Mint' | 'Excellent' | 'Good' | null;
  movement: 'Automatic' | 'Quartz' | 'Mechanic';
  caseSizeMm: number;
  priceUsd: number;
  hasBox: boolean;
  hasPapers: boolean;
  status: 'Available' | 'Sold' | 'Reserved';
  image: string;
}

function CatalogContent({ pieces, date }: { pieces: CatalogPieceView[]; date: string }) {
  const { t, lang } = useLanguage();
  const [brand, setBrand] = useState<string>('');
  const [preparing, setPreparing] = useState(false);

  const brands = useMemo(() => Array.from(new Set(pieces.map((p) => p.brand))), [pieces]);
  const shown = useMemo(() => (brand ? pieces.filter((p) => p.brand === brand) : pieces), [pieces, brand]);

  const dateLabel = new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(`${date}T00:00:00Z`)
  );
  const movement = (m: CatalogPieceView['movement']) =>
    m === 'Automatic' ? t('Automático', 'Automatic') : m === 'Quartz' ? t('Cuarzo', 'Quartz') : t('Mecánico', 'Mechanical');

  // Photos load lazily; a printout needs all of them, so they are fetched first (with a ceiling, so a slow one never blocks the print).
  const print = async () => {
    setPreparing(true);
    await new Promise((r) => setTimeout(r, 50));
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.catalog-sheet img'));
    await Promise.race([
      Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise<void>((r) => { i.onload = i.onerror = () => r(); })))),
      new Promise((r) => setTimeout(r, 10_000)),
    ]);
    setPreparing(false);
    window.print();
  };

  const download = () => {
    const text = catalogCsv(
      // The CSV takes the same pieces the sheet shows, so a filtered brand is a filtered file.
      shown.map((p) => ({ ...p, year: p.year ?? undefined, condition: p.condition ?? undefined, images: [p.image], descriptionEs: undefined, descriptionEn: undefined })),
      lang,
      date
    );
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = catalogFileName(lang, date);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="page-enter min-h-screen bg-navy catalog-page">
      <div className="no-print">
        <Header />
      </div>

      <section className="pt-32 pb-8 px-6 catalog-head">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">{t('Catálogo', 'Catalog')}</p>
          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight">Panama Treasures</h1>
          <p className="text-offwhite/60 mt-4">
            {t(`Catálogo al ${dateLabel}`, `Catalog as of ${dateLabel}`)} · {shown.length} {shown.length === 1 ? t('pieza', 'piece') : t('piezas', 'pieces')}
          </p>
          <p className="text-offwhite/40 text-sm mt-1 max-w-2xl">
            {t(
              'Precios en USD, sujetos a disponibilidad. Cambian con cada publicación; confirme siempre con la tienda.',
              'Prices in USD, subject to availability. They change with every publication; always confirm with the shop.'
            )}
          </p>

          <div className="no-print mt-8 grid gap-4 md:grid-cols-2 max-w-3xl">
            <button type="button" onClick={print} disabled={preparing} className="btn-primary text-left" aria-label={t('Página imprimible', 'Printable page')}>
              {preparing ? t('Preparando…', 'Preparing…') : t('Página imprimible', 'Printable page')}
            </button>
            <button type="button" onClick={download} className="btn-outline text-left">
              {t('Archivo descargable (Excel)', 'Downloadable file (Excel)')}
            </button>
          </div>
          <p className="no-print text-offwhite/40 text-xs mt-3 max-w-3xl">
            {t(
              'Para guardar la página imprimible como PDF, elija “Guardar como PDF” en el diálogo de impresión.',
              'To save the printable page as a PDF, choose “Save as PDF” in the print dialog.'
            )}
          </p>

          <div className="no-print mt-8 flex flex-wrap gap-2" role="group" aria-label={t('Filtrar por marca', 'Filter by brand')}>
            {['', ...brands].map((b) => (
              <button
                key={b || 'all'}
                type="button"
                onClick={() => setBrand(b)}
                aria-pressed={brand === b}
                className={`px-3 py-1.5 text-2xs tracking-wide-lg uppercase border transition-colors ${
                  brand === b ? 'bg-gold/15 text-gold border-gold/40' : 'text-offwhite/50 border-gold/15 hover:text-offwhite'
                }`}
              >
                {b || t('Todas', 'All')}
              </button>
            ))}
          </div>
          <p className="no-print mt-4">
            <Link href="/compare" className="text-2xs text-gold tracking-wide-lg uppercase hover:text-offwhite transition-colors">
              {t('¿Quiere comparar piezas lado a lado? Hoja comparativa →', 'Want to compare pieces side by side? Comparison sheet →')}
            </Link>
          </p>
        </div>
      </section>

      <section className="px-6 pb-16">
        <div className="max-w-7xl mx-auto catalog-sheet">
          <ul className="divide-y divide-gold/10 border-y border-gold/10">
            {shown.map((p) => (
              <li key={p.id} className="catalog-row grid grid-cols-[72px_1fr_auto] md:grid-cols-[72px_2fr_1fr_1fr_1fr_auto] items-center gap-4 py-3">
                <div className="relative w-[72px] h-[72px] bg-navy-light overflow-hidden">
                  {p.image && <AppImage src={p.image} alt={`${p.brand} ${p.model} ${p.reference}`} fill sizes="72px" className="object-cover" priority={preparing} loading={preparing ? 'eager' : 'lazy'} />}
                </div>
                <div className="min-w-0">
                  <p className="text-offwhite">
                    <Link href={`/product/${p.slug}`} className="hover:text-gold transition-colors">
                      {p.brand} {p.model}
                    </Link>
                  </p>
                  <p className="text-offwhite/50 text-xs">
                    {p.reference ? `Ref. ${p.reference}` : ''}
                    {p.year ? ` · ${p.year}` : ''}
                  </p>
                </div>
                <p className="hidden md:block text-offwhite/70 text-sm">
                  {p.caseSizeMm} mm · {movement(p.movement)}
                </p>
                <p className="hidden md:block text-offwhite/70 text-sm">
                  {p.hasBox ? t('Con caja', 'With box') : t('Sin caja', 'No box')} · {p.hasPapers ? t('con papeles', 'with papers') : t('sin papeles', 'no papers')}
                </p>
                <p className="hidden md:block text-offwhite/70 text-sm">
                  {p.status === 'Reserved' ? t('Reservado', 'Reserved') : t('Disponible', 'Available')}
                </p>
                <p className="text-gold text-right whitespace-nowrap">{formatPrice(p.priceUsd)}</p>
              </li>
            ))}
          </ul>
          <p className="catalog-foot text-offwhite/40 text-xs mt-6">
            Panama Treasures · panamatreasures.com · {t('Catálogo al', 'Catalog as of')} {dateLabel}
          </p>
        </div>
      </section>

      <div className="no-print">
        <Footer />
        <CookieBanner />
      </div>
    </div>
  );
}

export default function CatalogClient(props: { pieces: CatalogPieceView[]; date: string }) {
  return (
    <LanguageProvider>
      <CatalogContent {...props} />
    </LanguageProvider>
  );
}
