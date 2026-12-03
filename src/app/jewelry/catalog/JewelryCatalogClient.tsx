'use client';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';
import { formatPrice } from '@/data/watches';
import ExtraFilterBoxes, { BasicFilterBoxes, hasExtraFilters } from '@/components/JewelryFilterBoxes';
import { CATEGORY_ONE, CATEGORY_PLURAL, NO_FILTERS, applyFilters, filterOptions, isListed, jewelryCsv, jewelryFileName, jewelryTitle, type JewelryCategory, type JewelryFilters, type JewelryPiece } from '@/lib/jewelry-catalog';

/** The jewelry and gems sheet, Excel file and PDF brochure: the same three things the watch catalog gives, grouped by type instead of brand. */
function Content({ pieces, date }: { pieces: JewelryPiece[]; date: string }) {
  const { t, lang } = useLanguage();
  const [f, setF] = useState<JewelryFilters>(NO_FILTERS);
  const set = (patch: Partial<JewelryFilters>) => setF((prev) => ({ ...prev, ...patch }));
  const category: JewelryCategory | '' = f.category === 'All' ? '' : f.category;
  const setCategory = (c: JewelryCategory | '') => set({ category: c || 'All' });
  const [preparing, setPreparing] = useState(false);
  // The brochure's photos stay unloaded (no src) until the print button is pressed, so opening the page costs nothing extra.
  const [armed, setArmed] = useState(false);

  const present = useMemo(() => Array.from(new Set(pieces.map((p) => p.category))), [pieces]);
  const options = useMemo(() => filterOptions(pieces), [pieces]);
  const shown = useMemo(() => applyFilters(pieces, f), [pieces, f]);
  const groups = useMemo(() => {
    const m = new Map<JewelryCategory, JewelryPiece[]>();
    for (const p of shown) {
      const list = m.get(p.category);
      if (list) list.push(p);
      else m.set(p.category, [p]);
    }
    return Array.from(m.entries());
  }, [shown]);
  const empty = pieces.length === 0;

  const dateLabel = new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));

  const print = async () => {
    setPreparing(true);
    setArmed(true);
    try {
      await new Promise((r) => setTimeout(r, 50));
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.catalog-print img'));
      const ready = Promise.all(imgs.map((i) => (i.complete && i.naturalWidth ? Promise.resolve() : i.decode().catch(() => undefined))));
      await Promise.race([ready, new Promise((r) => setTimeout(r, 20000))]);
    } finally {
      setPreparing(false);
    }
    window.print();
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([jewelryCsv(shown, lang, date)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = jewelryFileName(lang, date);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const status = (p: JewelryPiece) => (p.status === 'Reserved' ? t('Reservado', 'Reserved') : t('Disponible', 'Available'));
  const yesNo = (v: boolean) => (v ? t('Sí', 'Yes') : 'No');

  return (
    <div className="page-enter min-h-screen bg-navy catalog-page">
      <div className="no-print">
        <Header />
      </div>

      <section className="pt-32 pb-8 px-6 catalog-head">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">{t('Catálogo', 'Catalog')}</p>
          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight">{t('Joyas y gemas', 'Jewelry and gems')}</h1>
          <p className="text-offwhite/60 mt-4">
            {t(`Catálogo al ${dateLabel}`, `Catalog as of ${dateLabel}`)} · {shown.length} {shown.length === 1 ? t('pieza', 'piece') : t('piezas', 'pieces')}
          </p>
          <p className="text-offwhite/60 text-sm mt-1 max-w-2xl">
            {t('Precios en USD, sujetos a disponibilidad. Cambian con cada publicación; confirme siempre con la tienda.', 'Prices in USD, subject to availability. They change with every publication; always confirm with the shop.')}
          </p>

          {empty ? (
            <p className="no-print mt-8 max-w-2xl border border-gold/20 px-5 py-4 text-offwhite/70" role="status">
              {t('El catálogo de joyas y gemas se está preparando. Cuando la tienda cargue las piezas aparecerán aquí, con PDF y archivo descargable.', 'The jewelry and gems catalog is being prepared. When the shop loads the pieces they will appear here, with a PDF and a downloadable file.')}
            </p>
          ) : (
            <>
              <div className="no-print mt-8 grid gap-4 md:grid-cols-2 max-w-3xl">
                <button type="button" onClick={print} disabled={preparing} className="btn-primary text-left">
                  {preparing ? t('Preparando fotos…', 'Preparing photos…') : t('Catálogo en PDF', 'Catalog as PDF')}
                </button>
                <button type="button" onClick={download} className="btn-outline text-left">
                  {t('Archivo descargable (Excel)', 'Downloadable file (Excel)')}
                </button>
              </div>
              <p className="no-print text-offwhite/60 text-xs mt-3 max-w-3xl">
                {t(
                  'Se abre el diálogo de impresión: elija “Guardar como PDF” y active “Gráficos de fondo”. Sale como folleto: portada, índice por tipo, dos piezas por página con foto y precio.',
                  'The print dialog opens: choose “Save as PDF” and turn on “Background graphics”. It comes out as a brochure: cover, index by type, two pieces per page with photo and price.'
                )}
              </p>
              <div className="no-print mt-8 flex flex-wrap gap-2" role="group" aria-label={t('Filtrar por tipo', 'Filter by type')}>
                {(['', ...present] as (JewelryCategory | '')[]).map((c) => (
                  <button
                    key={c || 'all'}
                    type="button"
                    onClick={() => setCategory(c)}
                    aria-pressed={category === c}
                    className={`px-3 py-1.5 text-2xs tracking-wide-lg uppercase border transition-colors ${category === c ? 'bg-gold/15 text-gold border-gold/40' : 'text-offwhite/50 border-gold/15 hover:text-offwhite'}`}
                  >
                    {c ? CATEGORY_PLURAL[lang][c] : t('Todas', 'All')}
                  </button>
                ))}
              </div>
              {/* The same filters as the gallery; the PDF and the Excel file follow what is shown here. */}
              <div className="no-print mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 max-w-5xl">
                <BasicFilterBoxes f={f} set={set} pieces={pieces} />
                {hasExtraFilters(options) && <ExtraFilterBoxes f={f} set={set} options={options} />}
              </div>
              {JSON.stringify(f) !== JSON.stringify(NO_FILTERS) && (
                <p className="no-print mt-3">
                  <button type="button" onClick={() => setF(NO_FILTERS)} className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite transition-colors">{t('Limpiar filtros', 'Clear filters')}</button>
                </p>
              )}
            </>
          )}
          <p className="no-print mt-4">
            <Link href="/jewelry" className="text-2xs text-gold tracking-wide-lg uppercase hover:text-offwhite transition-colors">
              {t('← Ver la galería de joyas y gemas', '← See the jewelry and gems gallery')}
            </Link>
          </p>
        </div>
      </section>

      {!empty && (
        <>
          <section className="px-6 pb-16 catalog-onscreen">
            <div className="max-w-7xl mx-auto catalog-sheet">
              <ul className="divide-y divide-gold/10 border-y border-gold/10">
                {shown.map((p) => (
                  <li key={p.id} className="catalog-row grid grid-cols-[72px_1fr_auto] md:grid-cols-[72px_2fr_1fr_1fr_1fr_auto] items-center gap-4 py-3">
                    <div className="relative w-[72px] h-[72px] bg-navy-light overflow-hidden">
                      {p.image && <AppImage src={p.image} alt={jewelryTitle(p, lang)} fill sizes="72px" className="object-cover" loading="lazy" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-offwhite">
                        {isListed(p) ? (
                          <Link href={`/jewelry/${p.slug}`} className="hover:text-gold transition-colors">{jewelryTitle(p, lang)}</Link>
                        ) : (
                          jewelryTitle(p, lang)
                        )}
                      </p>
                      <p className="text-offwhite/50 text-xs">
                        {CATEGORY_ONE[lang][p.category]}
                        {p.reference ? ` · Ref. ${p.reference}` : ''}
                      </p>
                    </div>
                    <p className="hidden md:block text-offwhite/70 text-sm">
                      {p.material}
                      {p.weightG ? ` · ${p.weightG} g` : ''}
                    </p>
                    <p className="hidden md:block text-offwhite/70 text-sm">
                      {p.stones || '—'} · {p.hasCertificate ? t('con certificado', 'certified') : t('sin certificado', 'no certificate')}
                    </p>
                    <p className="hidden md:block text-offwhite/70 text-sm">{status(p)}</p>
                    <p className="text-gold text-right whitespace-nowrap">{formatPrice(p.priceUsd)}</p>
                  </li>
                ))}
              </ul>
              <p className="catalog-foot text-offwhite/60 text-xs mt-6">
                Panama Treasures · panamatreasures.com · {t('Joyas y gemas al', 'Jewelry and gems as of')} {dateLabel}
              </p>
            </div>
          </section>

          <section className="catalog-print" aria-hidden="true">
            <div className="cp-pg cp-dark cp-cover">
              <img className="cp-seal cp-logo" src="/logo-dark-gold.png" alt="" />
              <p className="cp-kicker">{t('Catálogo de', 'Catalog of')}</p>
              <h2 className="cp-title">{t('Joyas y gemas', 'Jewelry and gems')}</h2>
              <p className="cp-date">{dateLabel}</p>
              <p className="cp-count">
                {shown.length} {shown.length === 1 ? t('pieza', 'piece') : t('piezas', 'pieces')}
              </p>
            </div>
            <div className="cp-pg cp-dark cp-index">
              <h2 className="cp-h">{t('Índice', 'Index')}</h2>
              <ul>
                {groups.map(([c, list]) => (
                  <li key={c}>
                    <span>{CATEGORY_PLURAL[lang][c]}</span>
                    <span className="cp-n">{list.length}</span>
                  </li>
                ))}
              </ul>
            </div>
            {groups.map(([c, list]) => (
              <React.Fragment key={c}>
                <div className="cp-pg cp-dark cp-divider">
                  <h2 className="cp-brandname" style={{ fontSize: '46pt' }}>{CATEGORY_PLURAL[lang][c]}</h2>
                </div>
                {Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2)).map((pair) => (
                  <div className="cp-pg cp-dark cp-piece" key={pair[0].id}>
                    <p className="cp-wordmark">{CATEGORY_PLURAL[lang][c]}</p>
                    {pair.map((p) => (
                      <div className="cp-card" key={p.id}>
                        <div className="cp-info">
                          <p className="cp-pill">{jewelryTitle(p, lang)}</p>
                          <dl>
                            {p.reference && (<><dt>REF</dt><dd>{p.reference}</dd></>)}
                            {p.material && (<><dt>{t('Material', 'Material')}</dt><dd>{p.material}</dd></>)}
                            {p.weightG > 0 && (<><dt>{t('Peso', 'Weight')}</dt><dd>{p.weightG} g</dd></>)}
                            {p.stones && (<><dt>{t('Piedras', 'Stones')}</dt><dd>{p.stones}</dd></>)}
                            <dt>{t('Certificado', 'Certificate')}</dt>
                            <dd>{yesNo(p.hasCertificate)}</dd>
                            <dt>{t('Estuche', 'Box')}</dt>
                            <dd>{yesNo(p.hasBox)}</dd>
                          </dl>
                          <p className="cp-price">{formatPrice(p.priceUsd)}</p>
                        </div>
                        <div className="cp-photo">{p.image && <img src={armed ? p.image : undefined} alt="" loading="eager" />}</div>
                      </div>
                    ))}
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
        </>
      )}

      <div className="no-print">
        <Footer />
        <CookieBanner />
      </div>
    </div>
  );
}

export default function JewelryCatalogClient(props: { pieces: JewelryPiece[]; date: string }) {
  return (
    <LanguageProvider>
      <Content {...props} />
    </LanguageProvider>
  );
}
