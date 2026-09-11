'use client';
import React, { useEffect } from 'react';
import Link from 'next/link';
import AppImage from '@/components/ui/AppImage';
import { useCompare } from '@/context/CompareContext';
import { useLanguage } from '@/context/LanguageContext';
import { getWatchBySlug } from '@/data/watches';

export default function CompareTray() {
  const { slugs, remove, clear, href } = useCompare();
  const { t } = useLanguage();

  // The WhatsApp button is fixed to the same corner; lift it while the tray is
  // docked so the two never sit on top of each other.
  useEffect(() => {
    const cls = 'compare-tray-open';
    document.body.classList.toggle(cls, slugs.length > 0);
    return () => document.body.classList.remove(cls);
  }, [slugs.length]);

  if (slugs.length === 0) return null;

  const picked = slugs
    .map((slug) => getWatchBySlug(slug))
    .filter((w): w is NonNullable<typeof w> => Boolean(w));

  if (picked.length === 0) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[1000] bg-navy-mid/95 backdrop-blur border-t border-gold/20">
      <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-4">
        <p className="text-2xs text-offwhite/50 tracking-ultra uppercase hidden sm:block flex-shrink-0">
          {t('Comparar', 'Compare')}
        </p>

        <div className="flex items-center gap-2 flex-1 min-w-0 overflow-x-auto">
          {picked.map((w) => (
            <div
              key={w.slug}
              className="relative flex-shrink-0 w-12 h-12 border border-gold/20 bg-navy-light"
            >
              <AppImage
                src={w.images[0]}
                alt={`${w.brand} ${w.model}`}
                fill
                sizes="48px"
                className="object-cover"
              />
              <button
                type="button"
                onClick={() => remove(w.slug)}
                aria-label={t(`Quitar ${w.brand} ${w.model}`, `Remove ${w.brand} ${w.model}`)}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-navy border border-gold/40 text-offwhite/80 text-[10px] leading-none flex items-center justify-center hover:bg-gold hover:text-navy transition-colors"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={clear}
          className="text-2xs text-offwhite/40 tracking-wide uppercase hover:text-offwhite transition-colors hidden sm:block flex-shrink-0"
        >
          {t('Limpiar', 'Clear')}
        </button>

        <Link
          href={href}
          className="btn-primary flex-shrink-0 whitespace-nowrap !py-3 !px-5 text-2xs"
        >
          {picked.length < 2
            ? t('Añade otro', 'Add another')
            : t(`Comparar ${picked.length}`, `Compare ${picked.length}`)}
        </Link>
      </div>
    </div>
  );
}
