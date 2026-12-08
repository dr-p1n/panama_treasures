// The pieces a wishlist may point at: today's watches that are Available. The server reads them here, so a list never takes a title or a price from the browser.
import { watches } from '@/data/watches';
import type { Piece } from '@/lib/wishlist-logic';

export function availablePieces(): Piece[] {
  return watches.filter((w) => w.status === 'Available' && w.priceUsd > 0)
    .map((w) => ({ id: w.id, title: `${w.brand} ${w.model}`.replace(/\s+/g, ' ').trim(), image: w.images[0] ?? '', priceCents: Math.round(w.priceUsd * 100) }));
}
export const findPiece = (id: string): Piece | null => availablePieces().find((p) => p.id === id) ?? null;
