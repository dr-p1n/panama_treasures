'use client';
import React from 'react';
import Link from 'next/link';
import AppImage from '@/components/ui/AppImage';
import JewelryCompareToggle from '@/components/JewelryCompareToggle';
import { Silhouette, SILHOUETTES } from '@/components/Silhouettes';
import { formatPrice } from '@/data/watches';
import { useLanguage } from '@/context/LanguageContext';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { CATEGORY_ONE, jewelryTitle, type JewelryPiece } from '@/lib/jewelry-catalog';

/** The picture tile of a piece: its photo, or a quiet silhouette while it has none (never someone else's image). */
export function JewelryPhoto({ piece, sizes, priority = false, className = '' }: { piece: JewelryPiece; sizes: string; priority?: boolean; className?: string }) {
  const { lang } = useLanguage();
  if (piece.image) {
    return <AppImage src={piece.image} alt={`${jewelryTitle(piece, lang)} — ${CATEGORY_ONE[lang][piece.category]}`} fill sizes={sizes} className={`object-cover ${className}`} priority={priority} />;
  }
  return (
    <div className="absolute inset-0 flex items-center justify-center text-gold/40" aria-hidden="true">
      <Silhouette size={72} className="w-16 h-16">
        {SILHOUETTES[piece.category === 'ring' ? 'ring' : piece.category === 'necklace' || piece.category === 'chain' || piece.category === 'pendant' ? 'necklace' : 'gem']}
      </Silhouette>
    </div>
  );
}

export default function JewelryCard({ piece, priority = false }: { piece: JewelryPiece; priority?: boolean }) {
  const { t, lang } = useLanguage();
  const title = jewelryTitle(piece, lang);
  const waHref = trackedWhatsAppHref({
    itemId: piece.id,
    itemSlug: piece.slug,
    channel: 'jewelry-card',
    message: `Hola, me interesa: ${title}${piece.reference ? ` Ref. ${piece.reference}` : ''}`,
  });
  const detail = [piece.material, piece.weightG ? `${piece.weightG} g` : null, piece.stones].filter(Boolean).join(' · ');
  return (
    <div className="watch-card group">
      <Link href={`/jewelry/${piece.slug}`} className="block">
        <div className="card-image relative overflow-hidden aspect-square bg-navy-light">
          <JewelryPhoto piece={piece} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" priority={priority} />
          {piece.hasCertificate && (
            <span className="absolute top-3 right-3 text-2xs px-2 py-1 tracking-wide rounded-sm bg-navy/80 text-gold border border-gold/30">{t('Certificado', 'Certified')}</span>
          )}
        </div>
      </Link>
      <div className="p-5">
        <div className="flex justify-between items-start gap-2 mb-1">
          <div>
            <Link href={`/jewelry/${piece.slug}`}>
              <h4 className="font-subhead text-xl text-offwhite leading-tight hover:text-gold transition-colors">{title}</h4>
            </Link>
            <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mt-1 font-normal">{CATEGORY_ONE[lang][piece.category]}</p>
          </div>
          <p className="font-display text-lg text-offwhite font-medium flex-shrink-0">{formatPrice(piece.priceUsd)}</p>
        </div>
        <p className="text-2xs text-offwhite/50 tracking-wide mt-3 mb-4">
          {piece.reference ? `Ref. ${piece.reference}` : ''}
          {piece.reference && detail ? ' · ' : ''}
          {detail}
        </p>
        <div className="flex items-center justify-between gap-3 pt-4 border-t border-gold/10">
          <Link href={`/jewelry/${piece.slug}`} className="text-2xs text-offwhite tracking-wide-lg uppercase hover:text-gold transition-colors font-medium">
            {t('Ver detalles', 'View details')}
          </Link>
          <div className="flex items-center gap-4">
            <JewelryCompareToggle slug={piece.slug} />
            <a href={waHref} target="_blank" rel="noopener noreferrer" className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-gold transition-colors">
              {t('Consultar', 'Inquire')}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
