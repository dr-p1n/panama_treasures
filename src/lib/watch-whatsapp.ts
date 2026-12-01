import { Watch, formatPrice } from '@/data/watches';
import { SITE_URL } from '@/lib/schema';

// References in the inventory sheet that do not identify anything.
const PLACEHOLDER_REFS = new Set(['', 'N/A', 'NA', 'VINTAGE', '-']);

export function cleanReference(reference: string | undefined): string | null {
  const ref = (reference ?? '').trim();
  return PLACEHOLDER_REFS.has(ref.toUpperCase()) ? null : ref;
}

// The message a customer sends from a watch's WhatsApp button. The reference
// alone is not unique (several editions share one), so it carries the size,
// the price and the piece's own URL, which is what tells the team which one.
export function watchWhatsAppMessage(watch: Watch, offer?: { priceUsd: number } | null): string {
  const ref = cleanReference(watch.reference);
  const details = [
    `${watch.brand} ${watch.model}`,
    ref ? `Ref. ${ref}` : null,
    watch.caseSizeMm ? `${watch.caseSizeMm} mm` : null,
    offer ? `${formatPrice(offer.priceUsd)} (precio de la campaña)` : formatPrice(watch.priceUsd),
  ].filter(Boolean).join(' · ');

  return `Hola, me interesa esta pieza:\n${details}\n${SITE_URL}/product/${watch.slug}`;
}
