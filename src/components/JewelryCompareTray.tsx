'use client';
import React from 'react';
import Link from 'next/link';
import { useJewelryCompare } from '@/context/JewelryCompareContext';
import { useLanguage } from '@/context/LanguageContext';

/** A slim bar at the bottom while at least one piece is picked; it links to the comparison and can clear the pick. */
export default function JewelryCompareTray() {
  const { slugs, clear, href, loaded } = useJewelryCompare();
  const { t } = useLanguage();
  if (!loaded || slugs.length === 0) return null;
  return (
    <div className="no-print fixed bottom-0 inset-x-0 z-50 glass border-t border-gold/20" role="region" aria-label={t('Comparación de piezas', 'Piece comparison')}>
      <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
        <p className="text-sm text-offwhite/80">
          {slugs.length} {slugs.length === 1 ? t('pieza elegida', 'piece picked') : t('piezas elegidas', 'pieces picked')}
        </p>
        <div className="flex items-center gap-4">
          <button type="button" onClick={clear} className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite transition-colors">
            {t('Limpiar', 'Clear')}
          </button>
          <Link href={href} className="btn-primary !py-2 !px-5 text-2xs">
            {slugs.length < 2 ? t('Ver', 'View') : t('Comparar', 'Compare')}
          </Link>
        </div>
      </div>
    </div>
  );
}
