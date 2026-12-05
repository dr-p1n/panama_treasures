import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { watches } from '@/data/watches';
import BrandClient from './BrandClient';
import { brandEntity, watchImage, webPage } from '@/lib/schema';
import { brandFaq, faqPageSchema } from '@/data/page-faqs';

export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

// Convert brand display name -> URL slug ("TAG Heuer" -> "tag-heuer")
function brandToSlug(brand: string): string {
  return brand
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// All brand slugs that have at least one Available piece
function allBrandSlugs(): { slug: string; brand: string }[] {
  const seen = new Map<string, string>();
  for (const w of watches) {
    if (w.status !== 'Available') continue;
    const s = brandToSlug(w.brand);
    if (!seen.has(s)) seen.set(s, w.brand);
  }
  return Array.from(seen.entries()).map(([slug, brand]) => ({ slug, brand }));
}

function findBrandFromSlug(slug: string): string | null {
  const match = allBrandSlugs().find((b) => b.slug === slug);
  return match ? match.brand : null;
}

export async function generateStaticParams() {
  return allBrandSlugs().map(({ slug }) => ({ brand: slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ brand: string }>;
}): Promise<Metadata> {
  const { brand: brandSlug } = await params;
  const brand = findBrandFromSlug(brandSlug);
  if (!brand) {
    return { title: { absolute: '404 — Panama Treasures' }, robots: { index: false } };
  }
  const count = watches.filter((w) => w.status === 'Available' && w.brand === brand).length;
  const title = `${brand} Watches in Panama City — Pre-Owned, Authenticated | Panama Treasures`;
  const description = `${count} pre-owned ${brand} watches available in Panama City. Authenticated by experts, physical store, international shipping. Visit Panama Treasures.`;
  const canonical = `/watches/${brandSlug}`;
  return {
    title: { absolute: title.length > 70 ? `${brand} Watches Panama City — Panama Treasures` : title },
    description: description.length > 160 ? description.slice(0, 157) + '...' : description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function Page({ params }: { params: Promise<{ brand: string }> }) {
  const { brand: brandSlug } = await params;
  const brand = findBrandFromSlug(brandSlug);
  if (!brand) notFound();

  const items = watches.filter((w) => w.status === 'Available' && w.brand === brand);

  // ItemList schema for the brand
  const itemListSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${brand} Watches in Panama City — Panama Treasures`,
    description: `Pre-owned ${brand} watches available at Panama Treasures, Panama City. Authenticated by experts.`,
    url: `${SITE_URL}/watches/${brandSlug}`,
    numberOfItems: items.length,
    itemListElement: items.map((w, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Product',
        name: `${w.brand} ${w.model} ${w.reference}`,
        brand: brandEntity(w.brand),
        sku: w.id,
        description: `Pre-owned ${w.brand} ${w.model}, ref. ${w.reference}. Available at Panama Treasures, Panama City.`,
        image: watchImage(w),
        offers: {
          '@type': 'Offer',
          price: w.priceUsd.toFixed(2),
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          url: `${SITE_URL}/product/${w.slug}`,
          seller: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Panama Treasures' },
        },
        url: `${SITE_URL}/product/${w.slug}`,
      },
    })),
  };

  const breadcrumbId = `${SITE_URL}/watches/${brandSlug}#breadcrumb`;

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Collection', item: `${SITE_URL}/collection` },
      { '@type': 'ListItem', position: 3, name: brand, item: `${SITE_URL}/watches/${brandSlug}` },
    ],
  };

  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({
      path: `/watches/${brandSlug}`,
      name: `${brand} watches in Panama City — Panama Treasures`,
      description: `Pre-owned ${brand} watches available at Panama Treasures, Vía Belisario Porras, Panama City. Authenticated, with international shipping.`,
      type: 'CollectionPage',
      breadcrumbId,
    }),
    about: brandEntity(brand),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageSchema(`${SITE_URL}/watches/${brandSlug}`, brandFaq(brand))) }}
      />
      <BrandClient brand={brand} brandSlug={brandSlug} items={items} />
    </>
  );
}
