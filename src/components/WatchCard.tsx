'use client';
import React from 'react';
import Link from 'next/link';
import AppImage from '@/components/ui/AppImage';
import { Watch, formatPrice } from '@/data/watches';
import { useLanguage } from '@/context/LanguageContext';

interface WatchCardProps {
  watch: Watch;
  priority?: boolean;
}

export default function WatchCard({ watch, priority = false }: WatchCardProps) {
  const { t } = useLanguage();

  const conditionClass = {
    Mint: 'badge-mint',
    Excellent: 'badge-excellent',
    Good: 'badge-good',
  }[watch.condition];

  const conditionLabel = {
    Mint: t('Mint', 'Mint'),
    Excellent: t('Excelente', 'Excellent'),
    Good: t('Bueno', 'Good'),
  }[watch.condition];

  const waMsg = encodeURIComponent(
    `Hola, me interesa el ${watch.brand} ${watch.model} Ref. ${watch.reference}`
  );

  return (
    <div className="watch-card group">
      {/* Image */}
      <Link href={`/product-detail?slug=${watch.slug}`} className="block">
        <div className="card-image relative overflow-hidden aspect-square bg-offwhite-dark">
          <AppImage
            src={watch.images[0]}
            alt={`${watch.brand} ${watch.model} ${watch.reference} — ${watch.condition} condition`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover"
            priority={priority}
          />
          {/* Condition badge */}
          <span className={`absolute top-3 left-3 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${conditionClass}`}>
            {conditionLabel}
          </span>
        </div>
      </Link>

      {/* Info */}
      <div className="p-5">
        <div className="flex justify-between items-start gap-2 mb-1">
          <div>
            <p className="text-2xs text-charcoal-muted tracking-ultra uppercase mb-1">{watch.brand}</p>
            <Link href={`/product-detail?slug=${watch.slug}`}>
              <h3 className="font-display text-xl text-charcoal leading-tight hover:text-navy transition-colors">
                {watch.model}
              </h3>
            </Link>
          </div>
          <p className="font-display text-lg text-navy font-medium flex-shrink-0">
            {formatPrice(watch.priceUsd)}
          </p>
        </div>

        <p className="text-2xs text-charcoal-muted tracking-wide mb-4">
          Ref. {watch.reference} · {watch.year} · {watch.caseSizeMm}mm
        </p>

        <div className="flex items-center justify-between pt-4 border-t border-offwhite-dark">
          <Link
            href={`/product-detail?slug=${watch.slug}`}
            className="text-2xs text-navy tracking-wide-lg uppercase hover:text-gold transition-colors font-medium"
          >
            {t('Ver detalles', 'View details')}
          </Link>
          <a
            href={`https://wa.me/50768000000?text=${waMsg}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-2xs text-charcoal-muted tracking-wide uppercase hover:text-gold transition-colors"
          >
            {t('Consultar', 'Inquire')}
          </a>
        </div>
      </div>
    </div>
  );
}