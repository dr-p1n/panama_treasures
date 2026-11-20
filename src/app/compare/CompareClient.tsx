'use client';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CompareProvider, useCompare, MAX_COMPARE, compareHref } from '@/context/CompareContext';
import { Watch, getWatchBySlug, formatPrice } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';
import CompareTable from '@/components/CompareTable';
import { printModel } from '@/lib/print-model';

const PHOTO_KEY = 'pt-compare-photo';

function CompareBody() {
  const { t } = useLanguage();
  const { slugs, remove, clear, replaceAll, loaded } = useCompare();
  const params = useSearchParams();
  const router = useRouter();

  // A shared link must show the sender's comparison rather than whatever the
  // recipient last looked at — but the selection then has to become *theirs*,
  // editable like any other. Adopting the URL into state once, and rendering
  // only from state afterwards, is what makes Remove and Clear work here: while
  // the URL was the source of truth they emptied the store and changed nothing
  // on screen.
  const adopted = useRef(false);
  useEffect(() => {
    if (adopted.current || !loaded) return; // wait, or the provider's own load clobbers this
    adopted.current = true;
    const fromUrl = (params.get('w') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (fromUrl.length) replaceAll(fromUrl);
  }, [loaded, params, replaceAll]);

  // Keep the address bar in step so the link stays shareable after an edit, and
  // a reload doesn't resurrect watches that were just removed.
  useEffect(() => {
    if (!adopted.current) return;
    const next = compareHref(slugs);
    if (next !== window.location.pathname + window.location.search) {
      router.replace(next, { scroll: false });
    }
  }, [slugs, router]);

  // Photo size is a preference, not a mode — remember it, default to the
  // comfortable one.
  const [enlarged, setEnlarged] = useState(false);
  useEffect(() => {
    try {
      setEnlarged(localStorage.getItem(PHOTO_KEY) === 'large');
    } catch {
      // Storage blocked — the default is fine.
    }
  }, []);
  const choosePhotoSize = (large: boolean) => {
    setEnlarged(large);
    try {
      localStorage.setItem(PHOTO_KEY, large ? 'large' : 'comfortable');
    } catch {
      // Preference just won't persist.
    }
  };

  // Share: the address already carries the selection (?w=...), so sharing is sending that link.
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.origin + compareHref(slugs);
    try {
      if (navigator.share) {
        await navigator.share({ title: t('Comparación — Panama Treasures', 'Comparison — Panama Treasures'), url });
        return;
      }
    } catch {
      // Dismissed, or sharing blocked: fall back to copying the link.
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(t('Copie este enlace', 'Copy this link'), url);
    }
  };

  const watches = useMemo(
    () =>
      slugs
        .slice(0, MAX_COMPARE)
        .map((s) => getWatchBySlug(s))
        // A link may carry a piece that has since sold (or is reserved): compare shows only what is for sale.
        .filter((w): w is Watch => Boolean(w) && w!.status === 'Available'),
    [slugs]
  );

  if (watches.length === 0) {
    return (
      <div className="page-enter min-h-screen bg-navy">
        <Header />
        <section className="pt-32 pb-24 px-6">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">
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
        .map(
          (w) =>
            `• ${w.brand} ${w.model}${w.reference ? ` (${w.reference})` : ''} — ${formatPrice(w.priceUsd)}`
        )
        .join('\n'),
  });

  return (
    <div className="page-enter min-h-screen bg-navy compare-page">
      <div className="no-print">
        <Header />
      </div>

      <section className="pt-32 pb-10 px-6 compare-screen">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">
            {t('Comparar', 'Compare')}
          </p>
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight">
              {watches.length}{' '}
              {watches.length === 1 ? t('reloj', 'watch') : t('relojes', 'watches')}
            </h1>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                href="/collection"
                className="text-2xs text-gold tracking-wide-lg uppercase hover:text-offwhite transition-colors flex items-center gap-2"
              >
                <span aria-hidden="true">←</span>
                {t('Seguir viendo', 'Continue looking')}
              </Link>

              {/* Bigger photos stay one click away rather than being the
                  opening impression. */}
              <div
                className="flex items-center border border-gold/20"
                role="group"
                aria-label={t('Tamaño de las fotos', 'Photo size')}
              >
                {[
                  { large: false, es: 'Cómodo', en: 'Comfortable' },
                  { large: true, es: 'Grande', en: 'Large' },
                ].map((opt) => (
                  <button
                    key={opt.en}
                    type="button"
                    onClick={() => choosePhotoSize(opt.large)}
                    aria-pressed={enlarged === opt.large}
                    className={`px-3 py-1.5 text-2xs tracking-wide-lg uppercase transition-colors ${
                      enlarged === opt.large
                        ? 'bg-gold/15 text-gold'
                        : 'text-offwhite/60 hover:text-offwhite'
                    }`}
                  >
                    {t(opt.es, opt.en)}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={share}
                className="text-2xs text-gold tracking-wide-lg uppercase border border-gold/30 px-3 py-1.5 hover:bg-gold/10 transition-colors"
              >
                {copied ? t('Enlace copiado', 'Link copied') : t('Compartir comparación', 'Share comparison')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="text-2xs text-gold tracking-wide-lg uppercase border border-gold/30 px-3 py-1.5 hover:bg-gold/10 transition-colors"
              >
                {t('Descargar comparación (PDF)', 'Download comparison (PDF)')}
              </button>

              {watches.length > 1 && (
                <button
                  type="button"
                  onClick={clear}
                  className="text-2xs text-offwhite/60 tracking-wide-lg uppercase hover:text-offwhite transition-colors"
                >
                  {t('Limpiar selección', 'Clear selection')}
                </button>
              )}
            </div>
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
      <section className="px-6 pb-16 compare-screen">
        <div className="max-w-7xl mx-auto">
          {watches.length > 1 && (
            <p className="lg:hidden text-2xs text-offwhite/60 tracking-wide uppercase mb-3 flex items-center gap-2">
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
            <CompareTable watches={watches} onRemove={remove} enlarged={enlarged} />
          </div>

          {/* One enquiry for the whole shortlist */}
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-3 bg-[#25D366] text-[#0b0b0c] px-8 py-4 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-[#1fb55a] transition-colors w-full sm:w-auto"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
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
              {t('Seguir viendo y añadir otro', 'Continue looking — add another')}
            </Link>
          </div>
        </div>
      </section>

      <div className="no-print">
        <Footer />
        <CookieBanner />
      </div>

      {/* The PDF: one A4 page with the shortlist side by side, in the brochure's look. Hidden on screen. */}
      <section className="compare-print" aria-hidden="true">
        <div className="cp-pg cp-light cp-compare">
          <p className="cp-wordmark">{t('Comparación', 'Comparison')}</p>
          <table>
            <thead>
              <tr>
                <th />
                {watches.map((w) => (
                  <th key={w.slug}>
                    <div className="cp-cphoto">{w.images[0] && <img src={w.images[0]} alt="" />}</div>
                    <span className="cp-cbrand">{w.brand}</span>
                    <span className="cp-cmodel">{printModel(w.model)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>REF</td>
                {watches.map((w) => (
                  <td key={w.slug}>{w.reference || '—'}</td>
                ))}
              </tr>
              <tr>
                <td>{t('Tamaño', 'Size')}</td>
                {watches.map((w) => (
                  <td key={w.slug}>{w.caseSizeMm} mm</td>
                ))}
              </tr>
              <tr>
                <td>{t('Movimiento', 'Movement')}</td>
                {watches.map((w) => (
                  <td key={w.slug}>
                    {w.movement === 'Automatic' ? t('Automático', 'Automatic') : w.movement === 'Quartz' ? t('Cuarzo', 'Quartz') : t('Mecánico', 'Mechanical')}
                  </td>
                ))}
              </tr>
              <tr>
                <td>{t('Caja', 'Box')}</td>
                {watches.map((w) => (
                  <td key={w.slug}>{w.hasBox ? t('Sí', 'Yes') : t('No', 'No')}</td>
                ))}
              </tr>
              <tr>
                <td>{t('Papeles', 'Papers')}</td>
                {watches.map((w) => (
                  <td key={w.slug}>{w.hasPapers ? t('Sí', 'Yes') : t('No', 'No')}</td>
                ))}
              </tr>
              <tr className="cp-total">
                <td>{t('Precio', 'Price')}</td>
                {watches.map((w) => (
                  <td key={w.slug}>{formatPrice(w.priceUsd)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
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
