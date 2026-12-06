import { watches } from '@/data/watches';

/** A brand shows in the header menu only when it has at least this many pieces for sale. */
export const NAV_BRAND_MIN_PIECES = 3;

// Same slug rule as src/app/watches/[brand]/page.tsx (and sitemap.ts), so the
// link in the menu is the URL that page generates.
export function brandToSlug(brand: string): string {
  return brand
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface NavBrand {
  brand: string;
  slug: string;
  count: number;
}

/**
 * Brands for the "Comprar" menu, read from the inventory (no names written by
 * hand). Only `Available` pieces count: /watches/[brand] is generated only for
 * brands with at least one Available piece, so a brand listed here always has
 * its page. Most pieces first, ties in alphabetical order.
 */
export function navBrands(): NavBrand[] {
  const counts = new Map<string, number>();
  for (const w of watches) {
    if (w.status !== 'Available') continue;
    counts.set(w.brand, (counts.get(w.brand) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count >= NAV_BRAND_MIN_PIECES)
    .map(([brand, count]) => ({ brand, slug: brandToSlug(brand), count }))
    .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
}
