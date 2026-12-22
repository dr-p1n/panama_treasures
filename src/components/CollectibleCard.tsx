'use client';
import React from 'react';
import Link from 'next/link';
import AppImage from '@/components/ui/AppImage';
import { formatPrice } from '@/data/watches';
import { useLanguage } from '@/context/LanguageContext';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { CATEGORY_ONE, collectibleTitle, countryName, gradeLine, isCertified, metalLabel, type CollectiblePiece } from '@/lib/collectible-catalog';

/** The picture of a piece. Contained, not cropped: a slabbed coin or a banknote must be seen whole (AppImage sets `cover` inline, hence the `!`). */
export function CollectiblePhoto({ piece, sizes, priority = false }: { piece: CollectiblePiece; sizes: string; priority?: boolean }) {
  const { lang } = useLanguage();
  return <AppImage src={piece.image} alt={`${collectibleTitle(piece, lang)} — ${CATEGORY_ONE[lang][piece.category]}`} fill sizes={sizes} className="!object-contain" priority={priority} />;
}

export default function CollectibleCard({ piece, priority = false }: { piece: CollectiblePiece; priority?: boolean }) {
  const { t, lang } = useLanguage();
  const title = collectibleTitle(piece, lang);
  const waHref = trackedWhatsAppHref({
    itemId: piece.id,
    itemSlug: piece.slug,
    channel: 'collectible-card',
    message: `Hola, me interesa: ${title} ${piece.year}${piece.grade ? ` ${piece.grade}` : ''}`,
  });
  const detail = [countryName(piece.country, lang), piece.year, metalLabel(piece)].filter(Boolean).join(' · ');
  return (
    <div className="watch-card group">
      <Link href={`/collectibles/${piece.slug}`} className="block">
        <div className="card-image relative overflow-hidden aspect-square bg-navy-light">
          <CollectiblePhoto piece={piece} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" priority={priority} />
          {isCertified(piece) && (
            <span className="absolute top-3 right-3 text-2xs px-2 py-1 tracking-wide rounded-sm bg-navy/80 text-gold border border-gold/30">{t('Certificado', 'Certified')}</span>
          )}
        </div>
      </Link>
      <div className="p-5">
        <div className="flex justify-between items-start gap-2 mb-1">
          <div>
            <Link href={`/collectibles/${piece.slug}`}>
              <h4 className="font-subhead text-xl text-offwhite leading-tight hover:text-gold transition-colors">{title}</h4>
            </Link>
            <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mt-1 font-normal">{CATEGORY_ONE[lang][piece.category]}</p>
          </div>
          <p className="font-display text-lg text-offwhite font-medium flex-shrink-0">{formatPrice(piece.priceUsd)}</p>
        </div>
        <p className="text-2xs text-offwhite/50 tracking-wide mt-3">{detail}</p>
        <p className="text-2xs text-gold tracking-wide mt-1 mb-4">{gradeLine(piece, lang)}</p>
        <div className="flex items-center justify-between gap-3 pt-4 border-t border-gold/10">
          <Link href={`/collectibles/${piece.slug}`} className="text-2xs text-offwhite tracking-wide-lg uppercase hover:text-gold transition-colors font-medium">
            {t('Ver detalles', 'View details')}
          </Link>
          <a href={waHref} target="_blank" rel="noopener noreferrer" className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-gold transition-colors">
            {t('Consultar', 'Inquire')}
          </a>
        </div>
      </div>
    </div>
  );
}
