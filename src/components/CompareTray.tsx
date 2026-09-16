'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import AppImage from '@/components/ui/AppImage';
import CompareTable from '@/components/CompareTable';
import { useCompare } from '@/context/CompareContext';
import { useLanguage } from '@/context/LanguageContext';
import { getWatchBySlug } from '@/data/watches';

const MIN_PANEL = 220;
const DEFAULT_PANEL = 420;
const HEIGHT_KEY = 'pt-compare-height';

/** Header + strip sit above and below the scrolling table. If the table is
 *  allowed the full viewport the handle ends up off-screen, and then there is
 *  no way left to drag the panel back down. */
const CHROME = 150;

/** The site header is fixed at the top, so the panel stops short of it rather
 *  than growing over the navigation. */
const NAV_CLEARANCE = 88;

function maxPanel() {
  return Math.max(MIN_PANEL, window.innerHeight - CHROME - NAV_CLEARANCE);
}

export default function CompareTray() {
  const { slugs, remove, clear, href } = useCompare();
  const { t } = useLanguage();
  const pathname = usePathname();

  const [expanded, setExpanded] = useState(false);
  const [height, setHeight] = useState(DEFAULT_PANEL);
  const dragging = useRef(false);

  // Remember the height someone dragged to — re-dragging it on every visit is
  // the kind of small tax that stops people using the thing at all.
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(HEIGHT_KEY));
      if (saved >= MIN_PANEL) setHeight(Math.min(saved, maxPanel()));
    } catch {
      // Storage blocked — the default is fine.
    }
    // A height saved on a big screen must not strand the handle off the top of
    // a small one, so re-clamp whenever the viewport changes too.
    const onResize = () => setHeight((h) => Math.min(h, maxPanel()));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // The WhatsApp button is fixed to the same corner; lift it while the tray is
  // docked so the two never sit on top of each other.
  useEffect(() => {
    const cls = 'compare-tray-open';
    document.body.classList.toggle(cls, slugs.length > 0);
    return () => document.body.classList.remove(cls);
  }, [slugs.length]);

  // Drag the top edge to resize. Pointer events so it works with touch too.
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    dragging.current = true;
    (e.target as Element).setPointerCapture?.(e.pointerId);

    // Without this a drag that strays into the table selects its text instead.
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      if (!dragging.current) return;
      setHeight(Math.max(MIN_PANEL, Math.min(window.innerHeight - ev.clientY, maxPanel())));
    };
    const onUp = () => {
      dragging.current = false;
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setHeight((h) => {
        try {
          localStorage.setItem(HEIGHT_KEY, String(h));
        } catch {
          // Storage blocked — height just won't persist.
        }
        return h;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  if (slugs.length === 0) return null;

  const picked = slugs
    .map((slug) => getWatchBySlug(slug))
    .filter((w): w is NonNullable<typeof w> => Boolean(w));

  if (picked.length === 0) return null;

  const closeAll = () => {
    setExpanded(false);
    clear();
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[1000] bg-navy-mid/95 backdrop-blur border-t border-gold/20">
      {expanded && (
        <>
          {/* Resize handle */}
          <div
            onPointerDown={onPointerDown}
            role="separator"
            aria-orientation="horizontal"
            aria-label={t('Ajustar altura', 'Resize panel')}
            className="h-3 cursor-ns-resize flex items-center justify-center group touch-none"
          >
            <span className="w-10 h-0.5 rounded bg-gold/30 group-hover:bg-gold/60 transition-colors" />
          </div>

          <div className="max-w-7xl mx-auto px-6 flex items-center justify-between gap-4 pb-2">
            <p className="text-2xs text-offwhite/50 tracking-ultra uppercase">
              {t(`Comparando ${picked.length}`, `Comparing ${picked.length}`)}
            </p>
            <div className="flex items-center gap-4">
              <Link
                href={href}
                className="text-2xs text-offwhite/40 tracking-wide uppercase hover:text-gold transition-colors hidden sm:block"
              >
                {t('Vista completa', 'Full view')}
              </Link>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label={t('Minimizar', 'Minimize')}
                title={t('Minimizar', 'Minimize')}
                className="w-7 h-7 flex items-center justify-center text-offwhite/60 hover:text-gold transition-colors"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              <button
                type="button"
                onClick={closeAll}
                aria-label={t('Cerrar comparación', 'Close comparison')}
                title={t('Cerrar', 'Close')}
                className="w-7 h-7 flex items-center justify-center text-offwhite/60 hover:text-gold transition-colors"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>

          <div
            className="max-w-7xl mx-auto px-6 pb-4 overflow-y-auto"
            style={{ height: `${height}px` }}
          >
            <CompareTable watches={picked} onRemove={remove} compact />
          </div>
        </>
      )}

      {/* Strip — always visible while anything is picked */}
      <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-4">
        <p className="text-2xs text-offwhite/50 tracking-ultra uppercase hidden sm:block flex-shrink-0">
          {t('Comparar', 'Compare')}
        </p>

        <div className="flex items-center gap-2 flex-1 min-w-0 overflow-x-auto">
          {picked.map((w) => {
            // The shortlist is the natural way to move between the watches you
            // are actually choosing between, so each thumbnail opens that
            // watch's page — full-size photo and specs — instead of being a
            // picture you cannot click. The one you are already looking at is
            // marked rather than linked to itself.
            const label = `${w.brand} ${w.model}`;
            const isCurrent = pathname === `/product/${w.slug}`;

            return (
              <div key={w.slug} className="relative flex-shrink-0">
                {isCurrent ? (
                  <span
                    aria-current="page"
                    title={t(`Viendo ${label}`, `Viewing ${label}`)}
                    className="block relative w-12 h-12 border-2 border-gold bg-navy-light"
                  >
                    <AppImage
                      src={w.images[0]}
                      alt={label}
                      fill
                      sizes="48px"
                      className="object-cover"
                    />
                  </span>
                ) : (
                  <Link
                    href={`/product/${w.slug}`}
                    title={t(`Ver ${label}`, `View ${label}`)}
                    aria-label={t(`Ver ${label}`, `View ${label}`)}
                    className="block relative w-12 h-12 border border-gold/20 bg-navy-light hover:border-gold focus-visible:border-gold transition-colors"
                  >
                    <AppImage
                      src={w.images[0]}
                      alt={label}
                      fill
                      sizes="48px"
                      className="object-cover"
                    />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => remove(w.slug)}
                  aria-label={t(`Quitar ${label}`, `Remove ${label}`)}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-navy border border-gold/40 text-offwhite/80 text-[10px] leading-none flex items-center justify-center hover:bg-gold hover:text-navy transition-colors"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="btn-primary flex-shrink-0 whitespace-nowrap !py-3 !px-5 text-2xs"
        >
          {picked.length < 2
            ? t('Añade otro', 'Add another')
            : expanded
              ? t('Ocultar tabla', 'Hide table')
              : t(`Comparar ${picked.length}`, `Compare ${picked.length}`)}
        </button>

        <button
          type="button"
          onClick={closeAll}
          aria-label={t('Cerrar comparación', 'Close comparison')}
          title={t('Cerrar', 'Close')}
          className="w-7 h-7 flex-shrink-0 flex items-center justify-center text-offwhite/50 hover:text-gold transition-colors"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
