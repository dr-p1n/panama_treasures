'use client';
import React, { useMemo } from 'react';
import Link from 'next/link';
import AppImage from '@/components/ui/AppImage';
import { useLanguage } from '@/context/LanguageContext';
import { Watch, formatPrice } from '@/data/watches';

type Row = {
  label: string;
  /** Rendered value per watch. */
  value: (w: Watch) => React.ReactNode;
  /** Comparable key — rows whose watches all share one are dimmed as "same". */
  key: (w: Watch) => string | number;
  /** Optional: which watches deserve a quiet mark as the strongest on this row. */
  best?: (all: Watch[]) => Set<string>;
};

interface CompareTableProps {
  watches: Watch[];
  onRemove: (slug: string) => void;
  /** Tray variant: smaller photos and tighter rows so it fits in a docked panel. */
  compact?: boolean;
  /** Opt-in bigger photos on the full page. Off by default: the columns are
   *  fluid, so an uncapped square photo grows to the column width — with two
   *  watches on a laptop that is a ~570px image and the table below it is
   *  pushed off-screen. The comparison, not the photograph, is the point of
   *  this page on first glance. */
  enlarged?: boolean;
}

export default function CompareTable({
  watches,
  onRemove,
  compact = false,
  enlarged = false,
}: CompareTableProps) {
  const { t } = useLanguage();

  const rows: Row[] = useMemo(
    () => [
      {
        label: t('Precio', 'Price'),
        value: (w) => (
          <span className={`font-display text-offwhite ${compact ? 'text-base' : 'text-xl'}`}>
            {formatPrice(w.priceUsd)}
          </span>
        ),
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
            w.condition === 'Mint' ? (
              t('Como nuevo', 'Mint')
            ) : w.condition === 'Excellent' ? (
              t('Excelente', 'Excellent')
            ) : (
              t('Bueno', 'Good')
            )
          ) : (
            <span className="text-offwhite/40">—</span>
          ),
        key: (w) => w.condition ?? '',
      },
    ],
    [t, compact]
  );

  // Rows nothing in the selection has (year, condition) drop out entirely.
  const visibleRows = rows.filter((r) => watches.some((w) => r.key(w) !== ''));

  const gridCols = compact
    ? `minmax(92px, 108px) repeat(${watches.length}, minmax(132px, 1fr))`
    : `minmax(104px, 132px) repeat(${watches.length}, minmax(158px, 1fr))`;
  const cellPad = compact ? 'px-3 py-2' : 'px-4 py-4';

  return (
    <div className="overflow-x-auto border border-gold/10">
      <div className="min-w-max">
        {/* Photos + names */}
        <div className="grid border-b border-gold/10" style={{ gridTemplateColumns: gridCols }}>
          <div className="bg-navy-mid sticky left-0 z-10 border-r border-gold/10" />
          {watches.map((w) => (
            <div
              key={w.slug}
              className={`${compact ? 'p-2' : 'p-4'} border-l border-gold/5 bg-navy-mid relative`}
            >
              <button
                type="button"
                onClick={() => onRemove(w.slug)}
                aria-label={t(`Quitar ${w.brand} ${w.model}`, `Remove ${w.brand} ${w.model}`)}
                className="absolute top-2 right-2 z-10 w-5 h-5 rounded-full bg-navy/80 border border-gold/30 text-offwhite/70 text-xs leading-none flex items-center justify-center hover:bg-gold hover:text-navy transition-colors"
              >
                ×
              </button>
              <Link href={`/product/${w.slug}`} className="block">
                <div
                  className={`relative bg-navy-light ${
                    compact ? 'h-16 mb-2' : enlarged ? 'h-80 mb-3' : 'h-44 mb-3'
                  }`}
                >
                  <AppImage
                    src={w.images[0]}
                    alt={`${w.brand} ${w.model} ${w.reference}`}
                    fill
                    sizes={
                      compact
                        ? '132px'
                        : enlarged
                          ? '(max-width: 640px) 70vw, 340px'
                          : '(max-width: 640px) 50vw, 220px'
                    }
                    /* contain, not cover: the box is wider than it is tall now,
                       and cover would crop the top and bottom off the watch. */
                    className="object-contain"
                  />
                </div>
                <h2
                  className={`font-display text-offwhite leading-tight hover:text-gold/80 transition-colors ${
                    compact ? 'text-sm' : 'text-lg'
                  }`}
                >
                  {w.brand}
                </h2>
                <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mt-1 truncate">
                  {w.model}
                </p>
              </Link>
            </div>
          ))}
        </div>

        {/* Attribute rows */}
        {visibleRows.map((row) => {
          const allSame =
            watches.length > 1 && watches.every((w) => row.key(w) === row.key(watches[0]));
          const best = !allSame && row.best ? row.best(watches) : new Set<string>();

          return (
            <div
              key={row.label}
              className="grid border-b border-gold/5 last:border-b-0"
              style={{ gridTemplateColumns: gridCols }}
            >
              <div
                className={`sticky left-0 z-10 bg-navy-mid border-r border-gold/10 ${cellPad} text-2xs tracking-wide-lg uppercase ${
                  allSame ? 'text-offwhite/25' : 'text-offwhite/50'
                }`}
              >
                {row.label}
              </div>
              {watches.map((w) => (
                <div
                  key={w.slug}
                  className={`${cellPad} border-l border-gold/5 text-sm flex items-center gap-2 ${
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
            <div key={w.slug} className={`${cellPad} border-l border-gold/5`}>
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
  );
}
