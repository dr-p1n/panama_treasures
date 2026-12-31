'use client';
import React from 'react';
import Link from 'next/link';
import AppImage from '@/components/ui/AppImage';
import CompareToggle from '@/components/CompareToggle';
import { Watch, formatPrice } from '@/data/watches';
import { useLanguage } from '@/context/LanguageContext';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { watchWhatsAppMessage } from '@/lib/watch-whatsapp';
import { useLiveOffer } from '@/lib/use-live-offer';
import { isHolidayCampaign } from '@/lib/campaign-logic';

interface WatchCardProps {
  watch: Watch;
  priority?: boolean;
}

export default function WatchCard({ watch, priority = false }: WatchCardProps) {
  const { t } = useLanguage();
  const offer = useLiveOffer(watch.id, watch.priceUsd);

  const conditionClass = watch.condition
    ? { Mint: 'badge-mint', Excellent: 'badge-excellent', Good: 'badge-good' }[watch.condition]
    : '';

  const conditionLabel = watch.condition
    ? { Mint: t('Mint', 'Mint'), Excellent: t('Excelente', 'Excellent'), Good: t('Bueno', 'Good') }[watch.condition]
    : '';

  const paperChip = watch.hasBox && watch.hasPapers
    ? t('Caja + papeles', 'Box + papers')
    : watch.hasBox
      ? t('Caja', 'Box')
      : watch.hasPapers
        ? t('Papeles', 'Papers')
        : null;

  const waHref = trackedWhatsAppHref({
    itemId: watch.id,
    itemSlug: watch.slug,
    channel: 'card',
    message: watchWhatsAppMessage(watch),
  });

  return (
    <div className={`watch-card group${offer && isHolidayCampaign(offer.slug) ? ' holiday-lights' : ''}`}>
      {/* Image */}
      <Link href={`/product/${watch.slug}`} className="block">
        <div className="card-image relative overflow-hidden aspect-square bg-white">
          <AppImage
            src={watch.images[0]}
            alt={`${watch.brand} ${watch.model} ${watch.reference}${watch.condition ? ` — ${watch.condition} condition` : ''}`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover"
            priority={priority}
          />
          {/* Condition badge — only if condition is known */}
          {watch.condition && (
            <span className={`absolute top-3 left-3 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${conditionClass}`}>
              {conditionLabel}
            </span>
          )}
          {/* Box + papers chip — always known */}
          {paperChip && (
            <span className="absolute top-3 right-3 text-2xs px-2 py-1 tracking-wide rounded-sm bg-navy/80 text-gold border border-gold/30">
              {paperChip}
            </span>
          )}
        </div>
      </Link>

      {/* Info */}
      <div className="p-5">
        <div className="flex justify-between items-start gap-2 mb-1">
          <div>
            <Link href={`/product/${watch.slug}`}>
              <h4 className="font-subhead text-xl text-offwhite leading-tight hover:text-gold transition-colors">
                {watch.brand}
              </h4>
            </Link>
            <p className="text-2xs text-offwhite/50 tracking-ultra uppercase mt-1 font-normal">
              {watch.model}
            </p>
          </div>
          {offer ? (
            // Campaign live: the special price in rose gold with the catalog price struck through under it.
            <p className="flex-shrink-0 text-right">
              <span className="block font-display text-lg text-rosegold font-medium">{formatPrice(offer.priceUsd)}</span>
              <s className="block text-xs text-offwhite/55">
                <span className="sr-only">{t('Precio original: ', 'Original price: ')}</span>
                {formatPrice(offer.originalUsd)}
              </s>
            </p>
          ) : (
            <p className="font-display text-lg text-offwhite font-medium flex-shrink-0">
              {formatPrice(watch.priceUsd)}
            </p>
          )}
        </div>

        <p className="text-2xs text-offwhite/50 tracking-wide mt-3 mb-4">
          Ref. {watch.reference}{watch.year ? ` · ${watch.year}` : ''} · {watch.caseSizeMm}mm · {watch.movement}
        </p>

        <div className="flex items-center justify-between gap-3 pt-4 border-t border-gold/10">
          <Link
            href={`/product/${watch.slug}`}
            className="text-2xs text-offwhite tracking-wide-lg uppercase hover:text-gold transition-colors font-medium"
          >
            {t('Ver detalles', 'View details')}
          </Link>
          <div className="flex items-center gap-4">
            <CompareToggle slug={watch.slug} />
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-gold transition-colors"
            >
              {t('Consultar', 'Inquire')}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}