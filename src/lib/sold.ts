// Sold pieces: a record, not a listing. They keep a page and an archive entry (so a search for that model still
// finds the shop) but never a price, a buying Offer, a place in the collection, /catalog, the feed or compare.
// Pure and dependency-free so scripts/test-sold-pieces.mjs can import it without the Next build.

export interface SoldLike {
  id: string;
  slug: string;
  brand: string;
  model: string;
  reference: string;
  status: string;
  soldAt?: string;
}

/** Newest sale first; pieces without a date after the dated ones, then by id so the order is stable. */
export function soldWatches<T extends SoldLike>(all: readonly T[]): T[] {
  return all
    .filter((w) => w.status === 'Sold')
    .sort((a, b) => (b.soldAt ?? '').localeCompare(a.soldAt ?? '') || a.id.localeCompare(b.id));
}

/** A piece may be shown at a public URL only when it is for sale or sold; Reserved stays unlisted. */
export function isPubliclyListed(w: Pick<SoldLike, 'status'>): boolean {
  return w.status === 'Available' || w.status === 'Sold';
}

/** "noviembre de 2026" / "November 2026" from a YYYY-MM-DD day; empty when the day is missing or malformed. */
export function soldMonth(soldAt: string | undefined, lang: 'es' | 'en'): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(soldAt ?? '');
  if (!m) return '';
  const month = Number(m[2]);
  if (month < 1 || month > 12) return '';
  const es = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const en = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return lang === 'es' ? `${es[month - 1]} de ${m[1]}` : `${en[month - 1]} ${m[1]}`;
}

/** The only Offer a sold page may carry: it says the piece is gone and offers nothing to buy. */
export function soldOffer(siteUrl: string, slug: string) {
  return {
    '@type': 'Offer',
    availability: 'https://schema.org/SoldOut',
    url: `${siteUrl}/product/${slug}`,
    seller: { '@type': 'Organization', '@id': `${siteUrl}/#organization`, name: 'Panama Treasures' },
  };
}

export function brandSlug(brand: string): string {
  return brand
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
