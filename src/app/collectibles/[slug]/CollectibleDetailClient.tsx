'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import CollectibleCard, { CollectiblePhoto } from '@/components/CollectibleCard';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { formatPrice } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { CATEGORY_ONE, CATEGORY_PLURAL, collectibleTitle, countryName, finenessLabel, graderLabel, type CollectiblePiece } from '@/lib/collectible-catalog';

function Content({ piece, related }: { piece: CollectiblePiece; related: CollectiblePiece[] }) {
  const { t, lang } = useLanguage();
  const title = collectibleTitle(piece, lang);
  const waHref = trackedWhatsAppHref({
    itemId: piece.id,
    itemSlug: piece.slug,
    channel: 'collectible-detail',
    message: `Hola, me interesa: ${title} ${piece.year}${piece.grade ? ` ${piece.grade}` : ''} (${formatPrice(piece.priceUsd)}). ¿Podría darme más información?`,
  });
  // A row is shown only when the shop wrote the value; who graded the piece is always said.
  const rows = ([
    [t('Tipo', 'Type'), CATEGORY_ONE[lang][piece.category]],
    [t('País', 'Country'), countryName(piece.country, lang)],
    [t('Año', 'Year'), piece.year],
    [t('Denominación', 'Denomination'), piece.denomination],
    [t('Marca de ceca', 'Mint mark'), piece.mintMark],
    [t('Referencia de catálogo', 'Catalog reference'), piece.catalogRef],
    [t('Metal', 'Metal'), piece.material],
    [t('Pureza', 'Fineness'), finenessLabel(piece.fineness)],
    [t('Peso', 'Weight'), piece.weightG ? `${piece.weightG} g` : ''],
    [t('Diámetro', 'Diameter'), piece.diameterMm ? `${piece.diameterMm} mm` : ''],
    [t('Grado', 'Grade'), piece.grade],
    [t('Certificadora', 'Grading company'), graderLabel(piece.grader, lang)],
  ] as [string, string][]).filter(([, v]) => v);

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <div className="max-w-7xl mx-auto px-6 pt-36 pb-24">
        <nav aria-label="Breadcrumb" className="text-2xs tracking-wide uppercase text-offwhite/50 mb-8">
          <Link href="/collectibles" className="hover:text-gold transition-colors">{t('Coleccionables', 'Collectibles')}</Link>
          <span className="mx-2">/</span>
          <span className="text-offwhite/70">{CATEGORY_PLURAL[lang][piece.category]}</span>
        </nav>

        <div className="grid md:grid-cols-2 gap-12">
          <div className="relative aspect-square bg-navy-light overflow-hidden">
            <CollectiblePhoto piece={piece} sizes="(max-width: 768px) 100vw, 50vw" priority />
          </div>
          <div>
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">{CATEGORY_ONE[lang][piece.category]}</p>
            <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight">{title}</h1>
            <p className="font-display text-3xl text-gold mt-6">{formatPrice(piece.priceUsd)}</p>
            <p className="text-offwhite/50 text-xs mt-2">{t('Precio en USD, sujeto a disponibilidad.', 'Price in USD, subject to availability.')}</p>

            <dl className="mt-8 divide-y divide-gold/10 border-y border-gold/10">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-6 py-3 text-sm">
                  <dt className="text-offwhite/50">{k}</dt>
                  <dd className="text-offwhite text-right">{v}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-8 flex flex-wrap items-center gap-6">
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="btn-primary inline-block">
                {t('Consultar por WhatsApp', 'Inquire on WhatsApp')}
              </a>
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-24 pt-12 border-t border-gold/10">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">{t('Más piezas', 'More pieces')}</p>
            <h2 className="font-display text-3xl text-offwhite font-light mb-8">{t('Del mismo tipo', 'Of the same type')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {related.map((p) => (
                <CollectibleCard key={p.id} piece={p} />
              ))}
            </div>
          </section>
        )}
      </div>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function CollectibleDetailClient(props: { piece: CollectiblePiece; related: CollectiblePiece[] }) {
  return (
    <LanguageProvider>
      <Content {...props} />
    </LanguageProvider>
  );
}
