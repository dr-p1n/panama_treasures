import type { Metadata } from 'next';
import { jewelry } from '@/data/jewelry';
import { catalogDate, catalogJewelry } from '@/lib/jewelry-catalog';
import { webPage } from '@/lib/schema';
import JewelryCatalogClient from './JewelryCatalogClient';

const TITLE = 'Jewelry and Gems Catalog — Panama Treasures';
const DESCRIPTION = 'The Panama Treasures jewelry and gems catalog with prices: print it or download it as a spreadsheet. Panama City.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/jewelry/catalog' },
  // A dated, price-carrying copy of what the gallery already says; indexing it would compete with the piece pages.
  robots: { index: false, follow: true },
};

const pageSchema = { '@context': 'https://schema.org', ...webPage({ path: '/jewelry/catalog', name: TITLE, description: DESCRIPTION }) };

export default function Page() {
  // The page is prerendered, so this is the date of the build that carries the latest publish.
  const date = catalogDate(new Date());
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <JewelryCatalogClient pieces={catalogJewelry(jewelry)} date={date} />
    </>
  );
}
