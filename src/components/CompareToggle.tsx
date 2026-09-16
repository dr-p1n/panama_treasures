'use client';
import React from 'react';
import { useCompare, MAX_COMPARE } from '@/context/CompareContext';
import { useLanguage } from '@/context/LanguageContext';

export default function CompareToggle({ slug }: { slug: string }) {
  const { has, toggle, isFull } = useCompare();
  const { t } = useLanguage();
  const selected = has(slug);
  // At the cap, unselected watches can't be added — say why rather than
  // letting the tap do nothing.
  const disabled = !selected && isFull;

  return (
    <button
      type="button"
      onClick={() => toggle(slug)}
      disabled={disabled}
      aria-pressed={selected}
      title={
        disabled
          ? t(`Máximo ${MAX_COMPARE} relojes`, `Maximum ${MAX_COMPARE} watches`)
          : selected
            ? t('Quitar de la comparación', 'Remove from comparison')
            : t('Añadir a la comparación', 'Add to comparison')
      }
      className={`text-2xs tracking-wide uppercase transition-colors inline-flex items-center gap-1.5 ${
        selected
          ? 'text-gold'
          : disabled
            ? 'text-offwhite/20 cursor-not-allowed'
            : 'text-offwhite/50 hover:text-gold'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center w-3.5 h-3.5 border text-[9px] leading-none ${
          selected ? 'border-gold bg-gold text-navy' : 'border-current'
        }`}
      >
        {selected ? '✓' : ''}
      </span>
      {t('Comparar', 'Compare')}
    </button>
  );
}
