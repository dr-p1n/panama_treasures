'use client';
import React, { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import AppImage from '@/components/ui/AppImage';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CompareProvider, useCompare, MAX_COMPARE } from '@/context/CompareContext';
import { Watch, getWatchBySlug, formatPrice } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';

type Row = {
  label: string;
  /** Rendered value per watch. */
  value: (w: Watch) => React.ReactNode;
  /** Comparable key — rows whose watches all share one are dimmed as "same". */
  key: (w: Watch) => string | number;
  /** Optional: which watches deserve a quiet mark as the strongest on this row. */
  best?: (all: Watch[]) => Set<string>;
};

function CompareBody() {
  const { t } = useLanguage();
  const { slugs: stored, remove, clear } = useCompare();
  const params = useSearchParams();

  // The URL wins, so a link pasted into WhatsApp shows the sender's comparison
  // rather than whatever the recipient last looked at. Fall back to the stored
  // selection when someone lands on /compare bare.
  const fromUrl = (params.get('w') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const slugs = (fromUrl.length ? fromUrl : stored).slice(0, MAX_COMPARE);

  const watches = useMemo(
    () =>
      slugs
        .map((s) => getWatchBySlug(s))
        .filter((w): w is Watch => Boolean(w)),
    [slugs]
  );

  const rows: Row[] = useMemo(
    () => [
      {
        label: t('Precio', 'Price'),
        value: (w) => <span className="font-display text-xl text-offwhite">{formatPrice(w.priceUsd)}</span>,
        key: (w) => w.priceUsd,
        best: (all) => {
          const min = Math.min(...all.map((w) => w.priceUsd));
          return new Set(all.filter((w) => w.priceUsd === min).map((w) => w.slug));
        },
      },
      {
        label: t('Referencia', 'Reference'),
        value: (w) => <span className="font-mono text-xs">{w.reference || '—'}</span>,
        key: (w) => w.reference,
      },
      {
        label: t('Tamaño', 'Case size'),
        value: (w) => `${w.caseSizeMm}mm`,
        key: (w) => w.caseSizeMm,
      },
      {
        label: t('Movimiento', 'Movement'),
        value: (w) =>
          w.movement === 'Automatic'
            ? t('Automático', 'Automatic')
            : w.movement === 'Quartz'
              ? t('Cuarzo', 'Quartz')
              : t('Mecánico', 'Mechanical'),
        key: (w) => w.movement,
      },
      {
        label: t('Caja y papeles', 'Box & papers'),
        value: (w) => {
          const n = (w.hasBox ? 1 : 0) + (w.hasPapers ? 1 : 0);
          if (n === 2) return t('Caja + papeles', 'Box + papers');
          if (w.hasBox) return t('Solo caja', 'Box only');
          if (w.hasPapers) return t('Solo papeles', 'Papers only');
          return <span className="text-offwhite/40">{t('Ninguno', 'Neither')}</span>;
        },
        key: (w) => `${w.hasBox}-${w.hasPapers}`,
        best: (all) => {
          const score = (w: Watch) => (w.hasBox ? 1 : 0) + (w.hasPapers ? 1 : 0);
          const top = Math.max(...all.map(score));
          // Nothing to celebrate if none of them come with anything.
          if (top === 0) return new Set();
          return new Set(all.filter((w) => score(w) === top).map((w) => w.slug));
        },
      },
      {
        label: t('Año', 'Year'),
        value: (w) => (w.year ? String(w.year) : <span className="text-offwhite/40">—</span>),
        key: (w) => w.year ?? '',
      },
      {
        label: t('Condición', 'Condition'),
        value: (w) =>
          w.condition ? (
            w.condition === 'Mint'
              ? t('Como nuevo', 'Mint')
              : w.condition === 'Excellent'
                ? t('Excelente', 'Excellent')
                : t('Bueno', 'Good')
          ) : (
            <span className="text-offwhite/40">—</span>
          ),
        key: (w) => w.condition ?? '',
      },
    ],
    [t]
  );

  // Rows where every watch says the same thing are noise — keep them, but quiet.
  const visibleRows = rows.filter((r) => watches.some((w) => r.key(w) !== ''));

  if (watches.length === 0) {
    return (
      <div className="page-enter min-h-screen bg-navy">
        <Header />
        <section className="pt-32 pb-24 px-6">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-2xs text-gold tracking-ultra uppercase mb-5">
              {t('Comparar', 'Compare')}
            </p>
            <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-5">
              {t('Nada que comparar todavía', 'Nothing to compare yet')}
            </h1>
            <p className="text-offwhite/60 leading-relaxed mb-10 max-w-xl mx-auto">
              {t(
                'Elija hasta cuatro relojes en la colección y véalos lado a lado: precio, tamaño, movimiento, caja y papeles.',
                'Pick up to four watches in the collection and see them side by side: price, case size, movement, box and papers.'
              )}
            </p>
            <Link href="/collection" className="btn-primary">
              {t('Ver la colección', 'Browse the collection')}
            </Link>
          </div>
        </section>
        <Footer />
        <CookieBanner />
      </div>
    );
  }

  // A shortlist enquiry is about several watches at once, so there is no single
  // item_id to attribute it to — the slugs go in item_slug instead, the same way
  // the schema already treats non-item CTAs.
  const waHref = trackedWhatsAppHref({
    itemSlug: watches.map((w) => w.slug).join(','),
    channel: 'compare',
    message:
      t('Hola, me interesan estos relojes:', 'Hello, I am interested in these watches:') +
      '\n' +
      watches
        .map((w) => `• ${w.brand} ${w.model}${w.reference ? ` (${w.reference})` : ''} — ${formatPrice(w.priceUsd)}`)
        .join('\n'),
  });

  // 1 label column + one per watch, wide enough to stay legible while scrolling.
  const gridCols = `minmax(104px, 132px) repeat(${watches.length}, minmax(158px, 1fr))`;

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      <section className="pt-32 pb-10 px-6">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-5">
            {t('Comparar', 'Compare')}
          </p>
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight">
              {watches.length}{' '}
              <span className="italic text-gold-gradient">
                {watches.length === 1 ? t('reloj', 'watch') : t('relojes', 'watches')}
              </span>
            </h1>
            {watches.length > 1 && (
              <button
                type="button"
                onClick={clear}
                className="text-2xs text-offwhite/40 tracking-wide-lg uppercase hover:text-offwhite transition-colors"
              >
                {t('Limpiar selección', 'Clear selection')}
              </button>
            )}
          </div>
          <p className="text-offwhite/50 text-sm mt-4 max-w-2xl">
            {t(
              'Las filas idénticas aparecen atenuadas, para que solo resalte lo que realmente los diferencia.',
              'Rows where they match are dimmed, so only the real differences stand out.'
            )}
          </p>
        </div>
      </section>

      {/* Table */}
      <section className="px-6 pb-16">
        <div className="max-w-7xl mx-auto">
          {watches.length > 1 && (
            <p className="lg:hidden text-2xs text-offwhite/40 tracking-wide uppercase mb-3 flex items-center gap-2">
              <span aria-hidden="true">→</span>
              {t('Desliza para ver los demás', 'Swipe to see the rest')}
            </p>
          )}
          <div className="relative">
            {/* The columns scroll; without an edge fade the cut-off watch reads
                as a layout bug rather than as more content. */}
            {watches.length > 1 && (
              <div
                aria-hidden="true"
                className="lg:hidden pointer-events-none absolute top-0 right-0 bottom-0 w-12 z-20 bg-gradient-to-l from-navy to-transparent"
              />
            )}
          <div className="overflow-x-auto border border-gold/10">
            <div className="min-w-max">

              {/* Photos + names */}
              <div className="grid border-b border-gold/10" style={{ gridTemplateColumns: gridCols }}>
                <div className="bg-navy-mid sticky left-0 z-10 border-r border-gold/10" />
                {watches.map((w) => (
                  <div key={w.slug} className="p-4 border-l border-gold/5 bg-navy-mid relative">
                    <button
                      type="button"
                      onClick={() => remove(w.slug)}
                      aria-label={t(`Quitar ${w.brand} ${w.model}`, `Remove ${w.brand} ${w.model}`)}
                      className="absolute top-2 right-2 z-10 w-5 h-5 rounded-full bg-navy/80 border border-gold/30 text-offwhite/70 text-xs leading-none flex items-center justify-center hover:bg-gold hover:text-navy transition-colors"
                    >
                      ×
                    </button>
                    <Link href={`/product/${w.slug}`} className="block">
                      <div className="relative aspect-square bg-navy-light mb-3">
                        <AppImage
                          src={w.images[0]}
                          alt={`${w.brand} ${w.model} ${w.reference}`}
                          fill
                          sizes="(max-width: 640px) 50vw, 220px"
                          className="object-cover"
                        />
                      </div>
                      <h2 className="font-display text-lg text-offwhite leading-tight hover:text-gold/80 transition-colors">
                        {w.brand}
                      </h2>
                      <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mt-1">
                        {w.model}
                      </p>
                    </Link>
                  </div>
                ))}
              </div>

              {/* Attribute rows */}
              {visibleRows.map((row) => {
                const allSame =
                  watches.length > 1 &&
                  watches.every((w) => row.key(w) === row.key(watches[0]));
                const best = !allSame && row.best ? row.best(watches) : new Set<string>();

                return (
                  <div
                    key={row.label}
                    className="grid border-b border-gold/5 last:border-b-0"
                    style={{ gridTemplateColumns: gridCols }}
                  >
                    <div
                      className={`sticky left-0 z-10 bg-navy-mid border-r border-gold/10 px-4 py-4 text-2xs tracking-wide-lg uppercase ${
                        allSame ? 'text-offwhite/25' : 'text-offwhite/50'
                      }`}
                    >
                      {row.label}
                    </div>
                    {watches.map((w) => (
                      <div
                        key={w.slug}
                        className={`px-4 py-4 border-l border-gold/5 text-sm flex items-center gap-2 ${
                          allSame ? 'text-offwhite/40' : 'text-offwhite/90'
                        }`}
                      >
                        <span>{row.value(w)}</span>
                        {best.has(w.slug) && (
                          <span
                            className="text-[9px] tracking-wide uppercase text-gold border border-gold/40 px-1.5 py-0.5 leading-none flex-shrink-0"
                            aria-label={t('Mejor de la comparación', 'Best in this comparison')}
                          >
                            {t('Mejor', 'Best')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}

              {/* Per-watch actions */}
              <div className="grid border-t border-gold/10" style={{ gridTemplateColumns: gridCols }}>
                <div className="sticky left-0 z-10 bg-navy-mid border-r border-gold/10" />
                {watches.map((w) => (
                  <div key={w.slug} className="px-4 py-4 border-l border-gold/5">
                    <Link
                      href={`/product/${w.slug}`}
                      className="text-2xs text-offwhite tracking-wide-lg uppercase hover:text-gold transition-colors"
                    >
                      {t('Ver detalles', 'View details')}
                    </Link>
                  </div>
                ))}
              </div>

            </div>
          </div>
          </div>

          {/* One enquiry for the whole shortlist */}
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-3 bg-[#25D366] text-white px-8 py-4 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-[#1fb55a] transition-colors w-full sm:w-auto"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.858L.057 23.985l6.304-1.65A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.032-1.385l-.36-.214-3.742.98 1-3.644-.235-.374A9.818 9.818 0 1112 21.818z" />
              </svg>
              {watches.length === 1
                ? t('Consultar por este reloj', 'Ask about this watch')
                : t(`Consultar por estos ${watches.length}`, `Ask about these ${watches.length}`)}
            </a>
            <Link
              href="/collection"
              className="text-2xs text-offwhite/50 tracking-wide-lg uppercase hover:text-gold transition-colors"
            >
              {t('Añadir otro reloj', 'Add another watch')}
            </Link>
          </div>
        </div>
      </section>

      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function CompareClient() {
  return (
    <LanguageProvider>
      <CompareProvider>
        {/* useSearchParams needs a boundary on a statically rendered route. */}
        <Suspense fallback={<div className="min-h-screen bg-navy" />}>
          <CompareBody />
        </Suspense>
      </CompareProvider>
    </LanguageProvider>
  );
}
