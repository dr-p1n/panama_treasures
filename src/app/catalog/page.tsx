import type { Metadata } from 'next';
import { watches } from '@/data/watches';
import { catalogDate, catalogPieces } from '@/lib/catalog-export';
import { webPage } from '@/lib/schema';
import CatalogClient, { type CatalogPieceView } from './CatalogClient';

const TITLE = 'Catalog — Panama Treasures';
const DESCRIPTION = 'The Panama Treasures watch catalog with prices: print it or download it as a spreadsheet. Pre-owned luxury watches, Panama City.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/catalog' },
  // A dated, price-carrying copy of what the collection already says; indexing it would compete with the product pages.
  robots: { index: false, follow: true },
};

const pageSchema = { '@context': 'https://schema.org', ...webPage({ path: '/catalog', name: TITLE, description: DESCRIPTION }) };

export default function CatalogPage() {
  // The page is prerendered, so this is the date of the build that carries the latest publish.
  const date = catalogDate(new Date());
  const pieces: CatalogPieceView[] = catalogPieces(watches).map((w) => ({
    id: w.id,
    slug: w.slug,
    brand: w.brand,
    model: w.model,
    reference: w.reference,
    year: w.year ?? null,
    condition: w.condition ?? null,
    movement: w.movement,
    caseSizeMm: w.caseSizeMm,
    priceUsd: w.priceUsd,
    hasBox: w.hasBox,
    hasPapers: w.hasPapers,
    status: w.status,
    image: w.images[0] ?? '',
  }));
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <CatalogClient pieces={pieces} date={date} />
    </>
  );
}
