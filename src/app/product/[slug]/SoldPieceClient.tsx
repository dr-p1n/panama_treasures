'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CompareProvider } from '@/context/CompareContext';
import CompareTray from '@/components/CompareTray';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import AppImage from '@/components/ui/AppImage';
import { Watch } from '@/data/watches';
import { soldMonth } from '@/lib/sold';
import { trackedWhatsAppHref } from '@/lib/tracking';

interface Props {
  watch: Watch;
  related: Watch[];
}

// A sold piece: photo, specs, "Vendido", no price and no way to buy it. The one action is asking for something like it.
function SoldPieceContent({ watch, related }: Props) {
  const { t, lang } = useLanguage();
  const when = soldMonth(watch.soldAt, lang === 'es' ? 'es' : 'en');

  const waHref = trackedWhatsAppHref({
    itemId: watch.id,
    itemSlug: watch.slug,
    channel: 'sold-piece',
    message: `Hola, vi el ${watch.brand} ${watch.model} Ref. ${watch.reference} (ya vendido). Busco una pieza parecida, ¿pueden ayudarme?`,
  });

  const rows: [string, string][] = [
    [t('Referencia', 'Reference'), watch.reference],
    [t('Tamaño', 'Case size'), `${watch.caseSizeMm} mm`],
    [t('Movimiento', 'Movement'), watch.movement],
    [t('Caja', 'Box'), watch.hasBox ? t('Incluida', 'Included') : t('No', 'No')],
    [t('Papeles', 'Papers'), watch.hasPapers ? t('Incluidos', 'Included') : t('No', 'No')],
  ];

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      <div className="pt-28 pb-4 px-6 bg-navy-mid border-b border-gold/10">
        <div className="max-w-7xl mx-auto flex items-center gap-2 text-2xs text-offwhite/50 tracking-wide uppercase">
          <Link href="/" className="hover:text-gold transition-colors">{t('Inicio', 'Home')}</Link>
          <span>/</span>
          <Link href="/sold" className="hover:text-gold transition-colors">{t('Piezas vendidas', 'Sold pieces')}</Link>
          <span>/</span>
          <span className="text-offwhite/90">{watch.brand} {watch.model}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
          <div className="relative overflow-hidden bg-navy-light aspect-square max-h-[50vh] lg:max-h-none">
            <AppImage
              src={watch.images[0]}
              alt={`${watch.brand} ${watch.model} ${watch.reference}`}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
            <span className="absolute top-4 left-4 text-2xs px-2 py-1 font-semibold tracking-wide uppercase bg-navy/80 text-offwhite border border-offwhite/30">
              {t('Vendido', 'Sold')}
            </span>
          </div>

          <div>
            <p className="text-2xs tracking-ultra uppercase text-gold-dark mb-3">{watch.brand}</p>
            <h1 className="font-display text-4xl lg:text-5xl text-offwhite leading-tight">{watch.model}</h1>
            <p className="text-offwhite/60 mt-3">
              {t('Esta pieza ya fue vendida', 'This piece has been sold')}
              {when ? ` · ${when}` : ''}
            </p>

            <dl className="mt-8 divide-y divide-offwhite/10 border-y border-offwhite/10">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-6 py-3 text-sm">
                  <dt className="text-offwhite/60">{k}</dt>
                  <dd className="text-offwhite">{v}</dd>
                </div>
              ))}
            </dl>

            <div className="panel-glass mt-10 p-6">
              <h2 className="font-display text-2xl text-offwhite">
                {t('¿Buscas una pieza como esta?', 'Looking for a piece like this one?')}
              </h2>
              <p className="text-offwhite/70 mt-2 text-sm leading-relaxed">
                {t(
                  'Escríbenos y la buscamos por ti, o mira lo que tenemos disponible ahora.',
                  'Write to us and we will look for it, or see what we have available now.'
                )}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center px-6 py-3 bg-gold text-navy text-xs font-semibold tracking-ultra uppercase hover:bg-gold-light transition-colors"
                >
                  {t('Escribir por WhatsApp', 'Message on WhatsApp')}
                </a>
                <Link
                  href="/collection"
                  className="inline-flex items-center justify-center px-6 py-3 border border-offwhite/30 text-offwhite text-xs font-semibold tracking-ultra uppercase hover:border-gold hover:text-gold transition-colors"
                >
                  {t('Ver la colección', 'View the collection')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="px-6 pb-20">
          <div className="max-w-7xl mx-auto">
            <h2 className="font-display text-3xl text-offwhite mb-10">
              {t('Disponibles ahora', 'Available now')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {related.map((w) => (
                <WatchCard key={w.id} watch={w} />
              ))}
            </div>
          </div>
        </section>
      )}

      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function SoldPieceClient({ watch, related }: Props) {
  return (
    <LanguageProvider>
      <CompareProvider>
        <SoldPieceContent watch={watch} related={related} />
        <CompareTray />
      </CompareProvider>
    </LanguageProvider>
  );
}
