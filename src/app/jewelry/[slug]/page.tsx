import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getJewelBySlug, getRelatedJewelry, listedJewelry } from '@/data/jewelry';
import { CATEGORY_ONE, jewelryTitle, type JewelryPiece } from '@/lib/jewelry-catalog';
import { MERCHANT_RETURN_POLICY, absolute, webPage } from '@/lib/schema';
import JewelryDetailClient from './JewelryDetailClient';

// Only Available pieces get a page (a Reserved one is held for someone, a Sold one is gone), like the watches.
export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

// With no listed piece at all there is nothing to prerender, and the Cloudflare Pages build then refuses the route
// ("not configured to run with the Edge Runtime"): the second catalog is empty until its photos exist. So an empty list
// prerenders one slug that can never be a real piece (real slugs start with a letter or a digit) and that answers 404.
// Same fix as /campaigns/[slug].
const NO_PIECE = '__none__';

export async function generateStaticParams() {
  return listedJewelry.length ? listedJewelry.map((p) => ({ slug: p.slug })) : [{ slug: NO_PIECE }];
}

function buildTitle(p: JewelryPiece): string {
  const full = `${jewelryTitle(p, 'en')} — Panama Treasures`;
  return full.length <= 60 ? full : `${full.slice(0, 57)}...`;
}

function buildDescription(p: JewelryPiece): string {
  const bits = [p.material, p.weightG ? `${p.weightG} g` : '', p.stones, p.hasCertificate ? 'Certificate included' : ''].filter(Boolean).join(', ');
  const text = `${CATEGORY_ONE.en[p.category]}: ${jewelryTitle(p, 'en')}${p.reference ? `, ref. ${p.reference}` : ''}. ${bits ? `${bits}. ` : ''}Available at Panama Treasures, Panama City.`;
  return text.length > 155 ? `${text.slice(0, 152)}...` : text;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = getJewelBySlug(slug);
  if (!p) return {};
  const title = buildTitle(p);
  const description = buildDescription(p);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/jewelry/${p.slug}` },
    openGraph: { title, description, url: `/jewelry/${p.slug}`, type: 'website', ...(p.image ? { images: [{ url: p.image }] } : {}) },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const piece = getJewelBySlug(slug);
  if (!piece) notFound();
  const related = getRelatedJewelry(piece, 3);
  const name = jewelryTitle(piece, 'en');
  const description = buildDescription(piece);

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SITE_URL}/jewelry/${piece.slug}#product`,
    name,
    ...(piece.reference ? { mpn: piece.reference } : {}),
    description,
    ...(piece.image ? { image: absolute(piece.image) } : {}),
    sku: piece.id,
    category: piece.category === 'gem' ? 'Gemstones' : 'Jewelry',
    ...(piece.material ? { material: piece.material } : {}),
    ...(piece.weightG ? { weight: { '@type': 'QuantitativeValue', value: piece.weightG, unitCode: 'GRM' } } : {}),
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Type', value: CATEGORY_ONE.en[piece.category] },
      ...(piece.stones ? [{ '@type': 'PropertyValue', name: 'Stones', value: piece.stones }] : []),
      { '@type': 'PropertyValue', name: 'Certificate', value: piece.hasCertificate ? 'Included' : 'Not included' },
      { '@type': 'PropertyValue', name: 'Box', value: piece.hasBox ? 'Included' : 'Not included' },
    ],
    isRelatedTo: related.map((o) => ({ '@type': 'Product', '@id': `${SITE_URL}/jewelry/${o.slug}#product`, name: jewelryTitle(o, 'en'), url: `${SITE_URL}/jewelry/${o.slug}` })),
    offers: {
      '@type': 'Offer',
      price: piece.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      priceValidUntil: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      // generateStaticParams builds Available pieces only and dynamicParams is false, so InStock is always true here.
      availability: 'https://schema.org/InStock',
      url: `${SITE_URL}/jewelry/${piece.slug}`,
      seller: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Panama Treasures' },
      hasMerchantReturnPolicy: MERCHANT_RETURN_POLICY,
    },
  };
  // No aggregateRating or review markup, on purpose (the same rule as the watch pages).
  const breadcrumbId = `${SITE_URL}/jewelry/${piece.slug}#breadcrumb`;
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Jewelry and gems', item: `${SITE_URL}/jewelry` },
      { '@type': 'ListItem', position: 3, name, item: `${SITE_URL}/jewelry/${piece.slug}` },
    ],
  };
  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({ path: `/jewelry/${piece.slug}`, name, description, type: 'ItemPage', breadcrumbId }),
    mainEntity: { '@id': `${SITE_URL}/jewelry/${piece.slug}#product` },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <JewelryDetailClient piece={piece} related={related} />
    </>
  );
}
