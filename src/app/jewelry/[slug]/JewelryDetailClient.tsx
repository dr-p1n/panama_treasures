'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { JewelryCompareProvider } from '@/context/JewelryCompareContext';
import JewelryCompareTray from '@/components/JewelryCompareTray';
import JewelryCompareToggle from '@/components/JewelryCompareToggle';
import JewelryCard, { JewelryPhoto } from '@/components/JewelryCard';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { formatPrice } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { CATEGORY_ONE, CATEGORY_PLURAL, jewelryTitle, type JewelryPiece } from '@/lib/jewelry-catalog';

function Content({ piece, related }: { piece: JewelryPiece; related: JewelryPiece[] }) {
  const { t, lang } = useLanguage();
  const title = jewelryTitle(piece, lang);
  const waHref = trackedWhatsAppHref({
    itemId: piece.id,
    itemSlug: piece.slug,
    channel: 'jewelry-detail',
    message: `Hola, me interesa: ${title}${piece.reference ? ` Ref. ${piece.reference}` : ''} (${formatPrice(piece.priceUsd)}). ¿Podría darme más información?`,
  });
  const rows: [string, string][] = [
    [t('Tipo', 'Type'), CATEGORY_ONE[lang][piece.category]],
    ...(piece.reference ? ([[t('Referencia', 'Reference'), piece.reference]] as [string, string][]) : []),
    ...(piece.material ? ([[t('Material', 'Material'), piece.material]] as [string, string][]) : []),
    ...(piece.weightG ? ([[t('Peso', 'Weight'), `${piece.weightG} g`]] as [string, string][]) : []),
    ...(piece.stones ? ([[t('Piedras', 'Stones'), piece.stones]] as [string, string][]) : []),
    [t('Certificado', 'Certificate'), piece.hasCertificate ? t('Incluido', 'Included') : t('No incluido', 'Not included')],
    [t('Estuche', 'Box'), piece.hasBox ? t('Incluido', 'Included') : t('No incluido', 'Not included')],
  ];

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <div className="max-w-7xl mx-auto px-6 pt-36 pb-24">
        <nav aria-label="Breadcrumb" className="text-2xs tracking-wide uppercase text-offwhite/50 mb-8">
          <Link href="/jewelry" className="hover:text-gold transition-colors">{t('Joyas y gemas', 'Jewelry and gems')}</Link>
          <span className="mx-2">/</span>
          <span className="text-offwhite/70">{CATEGORY_PLURAL[lang][piece.category]}</span>
        </nav>

        <div className="grid md:grid-cols-2 gap-12">
          <div className="relative aspect-square bg-navy-light overflow-hidden">
            <JewelryPhoto piece={piece} sizes="(max-width: 768px) 100vw, 50vw" priority />
          </div>
          <div>
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">{CATEGORY_ONE[lang][piece.category]}</p>
            <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight">{title}</h1>
            <p className="font-display text-3xl text-gold mt-6">{formatPrice(piece.priceUsd)}</p>
            <p className="text-offwhite/50 text-xs mt-2">{t('Precio en USD, sujeto a disponibilidad. Confirme con la tienda.', 'Price in USD, subject to availability. Confirm with the shop.')}</p>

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
              <JewelryCompareToggle slug={piece.slug} />
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-24 pt-12 border-t border-gold/10">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">{t('Más piezas', 'More pieces')}</p>
            <h2 className="font-display text-3xl text-offwhite font-light mb-8">{t('Del mismo tipo', 'Of the same type')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {related.map((p) => (
                <JewelryCard key={p.id} piece={p} />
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

export default function JewelryDetailClient(props: { piece: JewelryPiece; related: JewelryPiece[] }) {
  return (
    <LanguageProvider>
      <JewelryCompareProvider>
        <Content {...props} />
        <JewelryCompareTray />
      </JewelryCompareProvider>
    </LanguageProvider>
  );
}
