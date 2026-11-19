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

/** "santos LARGE" and "SANTOS" both print as "Santos"; a word with a digit (a reference), a short all-caps one with no vowel (GMT, XL) or a roman numeral (II) is left as typed. Print only; the data is untouched. */
export function printModel(model: string): string {
  return model
    .split(/\s+/)
    .map((w) => (/\d/.test(w) || /^[IVX]+$/.test(w) || (w.length <= 3 && w === w.toUpperCase() && !/[AEIOU]/.test(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

function CatalogContent({ pieces, date }: { pieces: CatalogPieceView[]; date: string }) {
  const { t, lang } = useLanguage();
  const [brand, setBrand] = useState<string>('');
  const [preparing, setPreparing] = useState(false);
  // The brochure's photos stay unloaded (no src) until the print button is pressed, so opening /catalog costs nothing extra.
  const [armed, setArmed] = useState(false);

  const brands = useMemo(() => Array.from(new Set(pieces.map((p) => p.brand))), [pieces]);
  const shown = useMemo(() => (brand ? pieces.filter((p) => p.brand === brand) : pieces), [pieces, brand]);

  const dateLabel = new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(`${date}T00:00:00Z`)
  );
  const movement = (m: CatalogPieceView['movement']) =>
    m === 'Automatic' ? t('Automático', 'Automatic') : m === 'Quartz' ? t('Cuarzo', 'Quartz') : t('Mecánico', 'Mechanical');

  // The brochure carries the photos, so wait for them (up to 20 s) before the print dialog freezes the page.
  const print = async () => {
    setPreparing(true);
    setArmed(true);
    try {
      // Let React put the src on the brochure's images before looking for them.
      await new Promise((r) => setTimeout(r, 50));
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.catalog-print img'));
      const ready = Promise.all(imgs.map((i) => (i.complete && i.naturalWidth ? Promise.resolve() : i.decode().catch(() => undefined))));
      await Promise.race([ready, new Promise((r) => setTimeout(r, 20000))]);
    } finally {
      setPreparing(false);
    }
    window.print();
  };

  // Alphabetical by brand, like the index of the shop's own brochure; two pieces to a page.
  const groups = useMemo(() => {
    const m = new Map<string, CatalogPieceView[]>();
    for (const p of shown) {
      const list = m.get(p.brand);
      if (list) list.push(p);
      else m.set(p.brand, [p]);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));
  }, [shown]);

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
          <p className="text-2xs text-gold tracking-ultra uppercase mb-5">{t('Catálogo', 'Catalog')}</p>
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
            <button type="button" onClick={print} disabled={preparing} className="btn-primary text-left">
              {preparing ? t('Preparando fotos…', 'Preparing photos…') : t('Catálogo en PDF', 'Catalog as PDF')}
            </button>
            <button type="button" onClick={download} className="btn-outline text-left">
              {t('Archivo descargable (Excel)', 'Downloadable file (Excel)')}
            </button>
          </div>
          <p className="no-print text-offwhite/40 text-xs mt-3 max-w-3xl">
            {t(
              'Se abre el diálogo de impresión: elija “Guardar como PDF” y active “Gráficos de fondo”. Sale como folleto: portada, índice por marca, dos piezas por página con foto y precio.',
              'The print dialog opens: choose “Save as PDF” and turn on “Background graphics”. It comes out as a brochure: cover, brand index, two pieces per page with photo and price.'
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

      <section className="px-6 pb-16 catalog-onscreen">
        <div className="max-w-7xl mx-auto catalog-sheet">
          <ul className="divide-y divide-gold/10 border-y border-gold/10">
            {shown.map((p) => (
              <li key={p.id} className="catalog-row grid grid-cols-[72px_1fr_auto] md:grid-cols-[72px_2fr_1fr_1fr_1fr_auto] items-center gap-4 py-3">
                <div className="relative w-[72px] h-[72px] bg-navy-light overflow-hidden">
                  {p.image && <AppImage src={p.image} alt={`${p.brand} ${p.model} ${p.reference}`} fill sizes="72px" className="object-cover" loading="lazy" />}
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

      {/* The PDF: a brochure in the shop's own order (cover, about, brand index, brand pages, contact). Hidden on screen. */}
      <section className="catalog-print" aria-hidden="true">
        <div className="cp-pg cp-dark cp-cover">
          <img className="cp-seal" src="/logo-gold.png" alt="" />
          <p className="cp-kicker">{t('Catálogo de', 'Catalog of')}</p>
          <h2 className="cp-title">{t('Relojes', 'Watches')}</h2>
          <p className="cp-date">{dateLabel}</p>
          <p className="cp-count">
            {shown.length} {shown.length === 1 ? t('pieza', 'piece') : t('piezas', 'pieces')}
          </p>
        </div>

        <div className="cp-pg cp-dark cp-about">
          <h2 className="cp-h">{t('¿Quiénes somos?', 'Who we are')}</h2>
          <p>
            {t(
              'Panama Treasures es una tienda dedicada a la compra, venta y colección de artículos únicos y de valor. Nos especializamos en piezas que cuentan historia y conservan su esencia con el paso del tiempo.',
              'Panama Treasures is a shop devoted to buying, selling and collecting unique pieces of value. We specialise in pieces that tell a story and keep their essence over time.'
            )}
          </p>
          <p>
            {t(
              'Adquirimos y comercializamos oro, plata, relojes de gama media y alta, diamantes, monedas y billetes de colección, ofreciendo siempre una experiencia segura, confiable y transparente a cada cliente.',
              'We acquire and trade gold, silver, mid-range and high-end watches, diamonds, and collectible coins and banknotes, always offering a safe, reliable and transparent experience to every client.'
            )}
          </p>
          <p>
            {t(
              'Nuestro objetivo es conectar a los amantes de las piezas exclusivas con verdaderos tesoros, garantizando autenticidad, valoración justa y un servicio personalizado.',
              'Our aim is to connect lovers of exclusive pieces with true treasures, guaranteeing authenticity, fair valuation and personal service.'
            )}
          </p>
        </div>

        <div className="cp-pg cp-dark cp-index">
          <h2 className="cp-h">{t('Índice', 'Index')}</h2>
          <ul>
            {groups.map(([b, list]) => (
              <li key={b}>
                <span>{b}</span>
                <span className="cp-n">{list.length}</span>
              </li>
            ))}
          </ul>
        </div>

        {groups.map(([b, list]) => (
          <React.Fragment key={b}>
            <div className="cp-pg cp-dark cp-divider">
              {list[0]?.image && <img className="cp-hero" src={armed ? list[0].image : undefined} alt="" loading="eager" />}
              <h2 className="cp-brandname">{b}</h2>
            </div>
            {Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2)).map((pair) => (
              <div className="cp-pg cp-light" key={pair[0].id}>
                <p className="cp-wordmark">{b}</p>
                {pair.map((p) => (
                  <div className="cp-card" key={p.id}>
                    <div className="cp-info">
                      <p className="cp-pill">{printModel(p.model)}</p>
                      <dl>
                        {p.reference && (
                          <>
                            <dt>REF</dt>
                            <dd>{p.reference}</dd>
                          </>
                        )}
                        <dt>{t('Tamaño', 'Size')}</dt>
                        <dd>{p.caseSizeMm} mm</dd>
                        <dt>{t('Movimiento', 'Movement')}</dt>
                        <dd>{movement(p.movement)}</dd>
                        <dt>{t('Caja', 'Box')}</dt>
                        <dd>{p.hasBox ? t('Sí', 'Yes') : t('No', 'No')}</dd>
                        <dt>{t('Papeles', 'Papers')}</dt>
                        <dd>{p.hasPapers ? t('Sí', 'Yes') : t('No', 'No')}</dd>
                      </dl>
                      <p className="cp-price">{formatPrice(p.priceUsd)}</p>
                    </div>
                    <div className="cp-photo">{p.image && <img src={armed ? p.image : undefined} alt="" loading="eager" />}</div>
                  </div>
                ))}
                <p className="cp-bar">
                  <span>Panama Treasures</span>
                  <span>panamatreasures.com · {dateLabel}</span>
                </p>
              </div>
            ))}
          </React.Fragment>
        ))}

        <div className="cp-pg cp-dark cp-contact">
          <h2 className="cp-h">{t('Contáctanos', 'Contact us')}</h2>
          <ul>
            <li>WhatsApp · +507 6731-3004</li>
            <li>Instagram · @panama.treasures</li>
            <li>TikTok · @panama.treasures</li>
            <li>darioberbeyc@panamatreasures.com</li>
          </ul>
          <p className="cp-fine">{t('Precios en USD, sujetos a disponibilidad. Confirme siempre con la tienda.', 'Prices in USD, subject to availability. Always confirm with the shop.')}</p>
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
