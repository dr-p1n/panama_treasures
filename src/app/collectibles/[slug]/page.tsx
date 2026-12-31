import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCollectibleBySlug, getRelatedCollectibles, listedCollectibles } from '@/data/collectibles';
import { CATEGORY_ONE, CATEGORY_PLURAL, collectibleTitle, countryName, gradeLine, graderLabel, metalLabel, type CollectiblePiece } from '@/lib/collectible-catalog';
import { MERCHANT_RETURN_POLICY, absolute, webPage } from '@/lib/schema';
import CollectibleDetailClient from './CollectibleDetailClient';

// Only Available pieces get a page, like jewelry.
export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

// An empty list would leave nothing to prerender and the Cloudflare Pages build refuses the route: one slug that can never be a
// real piece is prerendered instead, and it answers 404. Same fix as /jewelry/[slug].
const NO_PIECE = '__none__';

export async function generateStaticParams() {
  return listedCollectibles.length ? listedCollectibles.map((p) => ({ slug: p.slug })) : [{ slug: NO_PIECE }];
}

function buildTitle(p: CollectiblePiece): string {
  const full = `${[collectibleTitle(p, 'en'), p.year, p.grade].filter(Boolean).join(' ')} — Panama Treasures`;
  return full.length <= 60 ? full : `${full.slice(0, 57)}...`;
}

function buildDescription(p: CollectiblePiece): string {
  const bits = [countryName(p.country, 'en'), p.year, metalLabel(p), gradeLine(p, 'en')].filter(Boolean).join(', ');
  const text = `${CATEGORY_ONE.en[p.category]}: ${collectibleTitle(p, 'en')}. ${bits ? `${bits}. ` : ''}Available at Panama Treasures, Panama City.`;
  return text.length > 155 ? `${text.slice(0, 152)}...` : text;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = getCollectibleBySlug(slug);
  if (!p) return {};
  const title = buildTitle(p);
  const description = buildDescription(p);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/collectibles/${p.slug}` },
    openGraph: { title, description, url: `/collectibles/${p.slug}`, type: 'website', images: [{ url: p.image }] },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const piece = getCollectibleBySlug(slug);
  if (!piece) notFound();
  const related = getRelatedCollectibles(piece, 3);
  const name = collectibleTitle(piece, 'en');
  const description = buildDescription(piece);

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SITE_URL}/collectibles/${piece.slug}#product`,
    name,
    description,
    image: absolute(piece.image),
    sku: piece.id,
    category: CATEGORY_PLURAL.en[piece.category],
    ...(piece.material ? { material: piece.material } : {}),
    ...(piece.weightG ? { weight: { '@type': 'QuantitativeValue', value: piece.weightG, unitCode: 'GRM' } } : {}),
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Type', value: CATEGORY_ONE.en[piece.category] },
      ...(piece.country ? [{ '@type': 'PropertyValue', name: 'Country', value: countryName(piece.country, 'en') }] : []),
      ...(piece.year ? [{ '@type': 'PropertyValue', name: 'Year', value: piece.year }] : []),
      ...(piece.grade ? [{ '@type': 'PropertyValue', name: 'Grade', value: piece.grade }] : []),
      { '@type': 'PropertyValue', name: 'Grading company', value: graderLabel(piece.grader, 'en') },
    ],
    isRelatedTo: related.map((o) => ({ '@type': 'Product', '@id': `${SITE_URL}/collectibles/${o.slug}#product`, name: collectibleTitle(o, 'en'), url: `${SITE_URL}/collectibles/${o.slug}` })),
    offers: {
      '@type': 'Offer',
      price: piece.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      priceValidUntil: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      // generateStaticParams builds Available pieces only and dynamicParams is false, so InStock is always true here.
      availability: 'https://schema.org/InStock',
      url: `${SITE_URL}/collectibles/${piece.slug}`,
      seller: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Panama Treasures' },
      hasMerchantReturnPolicy: MERCHANT_RETURN_POLICY,
    },
  };
  // No aggregateRating or review markup, on purpose (the same rule as the watch pages).
  const breadcrumbId = `${SITE_URL}/collectibles/${piece.slug}#breadcrumb`;
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Collectibles', item: `${SITE_URL}/collectibles` },
      { '@type': 'ListItem', position: 3, name, item: `${SITE_URL}/collectibles/${piece.slug}` },
    ],
  };
  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({ path: `/collectibles/${piece.slug}`, name, description, type: 'ItemPage', breadcrumbId }),
    mainEntity: { '@id': `${SITE_URL}/collectibles/${piece.slug}#product` },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <CollectibleDetailClient piece={piece} related={related} />
    </>
  );
}
