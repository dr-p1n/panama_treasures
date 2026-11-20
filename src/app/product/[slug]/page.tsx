import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { watches, getWatchBySlug, getRelatedWatches } from '@/data/watches';
import ProductDetailClient from './ProductDetailClient';
import SoldPieceClient from './SoldPieceClient';
import { isPubliclyListed, soldOffer } from '@/lib/sold';
import {
  MERCHANT_RETURN_POLICY,
  brandEntity,
  watchImage,
  watchImages,
  webPage,
} from '@/lib/schema';

export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

export async function generateStaticParams() {
  // Available pieces are listings; Sold ones stay as a record (no price, no Offer). Reserved pieces stay unlisted.
  return watches
    .filter(isPubliclyListed)
    .map(w => ({ slug: w.slug }));
}

function buildTitle(brand: string, model: string, reference: string, year?: number): string {
  const yearPart = year ? ` (${year})` : '';
  const full = `${brand} ${model} ${reference}${yearPart} — Panama Treasures`;
  if (full.length <= 60) return full;
  const compact = `${brand} ${model} ${reference} — Panama Treasures`;
  if (compact.length <= 60) return compact;
  const tighter = `${brand} ${model} — Panama Treasures`;
  if (tighter.length <= 60) return tighter;
  return tighter.slice(0, 57) + '...';
}

function buildSoldTitle(brand: string, model: string, reference: string): string {
  const full = `${brand} ${model} ${reference} — Sold | Panama Treasures`;
  if (full.length <= 60) return full;
  const tighter = `${brand} ${model} — Sold | Panama Treasures`;
  return tighter.length <= 60 ? tighter : tighter.slice(0, 57) + '...';
}

function buildSoldDescription(watch: NonNullable<ReturnType<typeof getWatchBySlug>>): string {
  const text = `Sold: ${watch.brand} ${watch.model}, ref. ${watch.reference}. A piece that passed through Panama Treasures, Panama City. Ask us for a similar one.`;
  return text.length > 155 ? text.slice(0, 152) + '...' : text;
}

function buildDescription(watch: ReturnType<typeof getWatchBySlug>): string {
  if (!watch) return '';
  const explicit = watch.descriptionEn?.trim();
  if (explicit) return explicit.length > 155 ? explicit.slice(0, 152) + '...' : explicit;
  const condition = watch.condition ? `${watch.condition} condition. ` : '';
  const papers = watch.hasBox && watch.hasPapers ? 'Box and papers. ' : watch.hasBox ? 'Original box. ' : watch.hasPapers ? 'Original papers. ' : '';
  const fallback = `${watch.brand} ${watch.model}, ref. ${watch.reference}. ${condition}${papers}Available at Panama Treasures, Panama City.`;
  return fallback.length > 155 ? fallback.slice(0, 152) + '...' : fallback;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const watch = getWatchBySlug(slug);
  if (!watch) {
    return { title: { absolute: '404 — Panama Treasures' }, robots: { index: false } };
  }
  if (!isPubliclyListed(watch)) {
    return { title: { absolute: '404 — Panama Treasures' }, robots: { index: false } };
  }
  const sold = watch.status === 'Sold';
  const title = sold ? buildSoldTitle(watch.brand, watch.model, watch.reference) : buildTitle(watch.brand, watch.model, watch.reference, watch.year);
  const description = sold ? buildSoldDescription(watch) : buildDescription(watch);
  const canonical = `/product/${slug}`;
  const imageUrl = watch.images[0]?.startsWith('http') ? watch.images[0] : `${SITE_URL}${watch.images[0]}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
      images: [{ url: imageUrl, width: 1200, height: 1200, alt: `${watch.brand} ${watch.model} ${watch.reference}` }],
      siteName: 'Panama Treasures',
      locale: 'en_US',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const watch = getWatchBySlug(slug);
  if (!watch || !isPubliclyListed(watch)) notFound();
  const related = getRelatedWatches(watch, 3);

  if (watch.status === 'Sold') {
    return <SoldPage watch={watch} related={related} />;
  }

  const boxTextEn = watch.hasBox ? 'Box included' : 'No box';
  const papersTextEn = watch.hasPapers ? 'papers included' : 'no papers';
  const generatedEn = `Available at our boutique. ${watch.brand} ${watch.model} ref. ${watch.reference}, ${watch.caseSizeMm}mm case, ${watch.movement.toLowerCase()} movement. ${boxTextEn}, ${papersTextEn}. Visit us in Panama City or contact us via WhatsApp.`;
  const descriptionEn = watch.descriptionEn || generatedEn;

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SITE_URL}/product/${watch.slug}#product`,
    name: `${watch.brand} ${watch.model} ${watch.reference}`,
    brand: brandEntity(watch.brand),
    model: watch.model,
    mpn: watch.reference,
    description: descriptionEn,
    image: watchImages(watch),
    sku: watch.id,
    itemCondition: 'https://schema.org/UsedCondition',
    category: 'Luxury Watches',
    ...(watch.year ? { productionDate: String(watch.year) } : {}),
    size: {
      '@type': 'QuantitativeValue',
      name: 'Case diameter',
      value: watch.caseSizeMm,
      unitCode: 'MMT',
    },
    // The pieces shown as "related" on the page. Each carries enough to be
    // useful without a second fetch — name, photo, price — and an @id that
    // resolves to the full Product on its own page.
    isRelatedTo: related.map((other) => ({
      '@type': 'Product',
      '@id': `${SITE_URL}/product/${other.slug}#product`,
      name: `${other.brand} ${other.model} ${other.reference}`,
      url: `${SITE_URL}/product/${other.slug}`,
      image: watchImage(other),
      brand: brandEntity(other.brand),
      offers: {
        '@type': 'Offer',
        price: other.priceUsd.toFixed(2),
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: `${SITE_URL}/product/${other.slug}`,
      },
    })),
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Movement', value: watch.movement },
      { '@type': 'PropertyValue', name: 'Case Size', value: `${watch.caseSizeMm}mm`, unitCode: 'MMT' },
      { '@type': 'PropertyValue', name: 'Reference', value: watch.reference },
      { '@type': 'PropertyValue', name: 'Box', value: watch.hasBox ? 'Included' : 'Not included' },
      { '@type': 'PropertyValue', name: 'Papers', value: watch.hasPapers ? 'Included' : 'Not included' },
      ...(watch.year ? [{ '@type': 'PropertyValue', name: 'Year', value: watch.year.toString() }] : []),
      ...(watch.condition ? [{ '@type': 'PropertyValue', name: 'Condition', value: watch.condition }] : []),
      ...(watch.category ? [{ '@type': 'PropertyValue', name: 'Category', value: watch.category }] : []),
    ],
    offers: {
      '@type': 'Offer',
      price: watch.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      // Google flags an offer with no expiry. The catalog is re-imported and
      // redeployed far more often than yearly, so a year out is never stale.
      priceValidUntil: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      // Unconditionally InStock is correct here: generateStaticParams only
      // builds Available slugs and dynamicParams is false, so a Sold piece has
      // no page to mislabel.
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/UsedCondition',
      url: `${SITE_URL}/product/${watch.slug}`,
      description: descriptionEn,
      seller: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Panama Treasures' },
      areaServed: 'Worldwide',
      // The real terms from /return-policy, not a generic stub.
      hasMerchantReturnPolicy: MERCHANT_RETURN_POLICY,
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: '0',
          currency: 'USD',
        },
        shippingDestination: [
          { '@type': 'DefinedRegion', addressCountry: 'PA' },
          { '@type': 'DefinedRegion', addressCountry: 'US' },
          { '@type': 'DefinedRegion', addressCountry: 'CA' },
          { '@type': 'DefinedRegion', addressCountry: 'MX' },
        ],
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 10, unitCode: 'DAY' },
        },
      },
    },
  };

  // No aggregateRating/review here on purpose: the only review this shop could
  // write about its own watch is its own, and Google disallows self-serving
  // review markup (it risks a manual action across every product page). Real
  // customer reviews, collected somewhere verifiable, are the way to get stars.
  const breadcrumbId = `${SITE_URL}/product/${watch.slug}#breadcrumb`;

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Collection', item: `${SITE_URL}/collection` },
      { '@type': 'ListItem', position: 3, name: `${watch.brand} ${watch.model}`, item: `${SITE_URL}/product/${watch.slug}` },
    ],
  };

  // ItemPage says what the page is; the Product above says what is on it.
  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({
      path: `/product/${watch.slug}`,
      name: `${watch.brand} ${watch.model} ${watch.reference}`,
      description: descriptionEn,
      type: 'ItemPage',
      breadcrumbId,
    }),
    mainEntity: { '@id': `${SITE_URL}/product/${watch.slug}#product` },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <ProductDetailClient watch={watch} related={related} />
    </>
  );
}

// A sold piece: a Product that says it is gone. No price, no priceValidUntil, no shipping or return terms, no buying
// Offer: the only Offer is availability SoldOut. The "related" pieces are available ones, so the page leads somewhere.
function SoldPage({ watch, related }: { watch: NonNullable<ReturnType<typeof getWatchBySlug>>; related: ReturnType<typeof getRelatedWatches> }) {
  const name = `${watch.brand} ${watch.model} ${watch.reference}`;
  const breadcrumbId = `${SITE_URL}/product/${watch.slug}#breadcrumb`;
  const description = buildSoldDescription(watch);

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SITE_URL}/product/${watch.slug}#product`,
    name,
    brand: brandEntity(watch.brand),
    model: watch.model,
    mpn: watch.reference,
    description,
    image: watchImages(watch),
    sku: watch.id,
    itemCondition: 'https://schema.org/UsedCondition',
    category: 'Luxury Watches',
    offers: soldOffer(SITE_URL, watch.slug),
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Sold pieces', item: `${SITE_URL}/sold` },
      { '@type': 'ListItem', position: 3, name: `${watch.brand} ${watch.model}`, item: `${SITE_URL}/product/${watch.slug}` },
    ],
  };

  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({ path: `/product/${watch.slug}`, name, description, type: 'ItemPage', breadcrumbId }),
    mainEntity: { '@id': `${SITE_URL}/product/${watch.slug}#product` },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <SoldPieceClient watch={watch} related={related} />
    </>
  );
}
