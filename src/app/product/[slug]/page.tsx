import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { watches, getWatchBySlug, getRelatedWatches } from '@/data/watches';
import ProductDetailClient from './ProductDetailClient';

export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

export async function generateStaticParams() {
  return watches
    .filter(w => w.status === 'Available')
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
  const title = buildTitle(watch.brand, watch.model, watch.reference, watch.year);
  const description = buildDescription(watch);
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
  if (!watch || watch.status !== 'Available') notFound();
  const related = getRelatedWatches(watch, 3);

  const boxTextEn = watch.hasBox ? 'Box included' : 'No box';
  const papersTextEn = watch.hasPapers ? 'papers included' : 'no papers';
  const generatedEn = `Available at our boutique. ${watch.brand} ${watch.model} ref. ${watch.reference}, ${watch.caseSizeMm}mm case, ${watch.movement.toLowerCase()} movement. ${boxTextEn}, ${papersTextEn}. Visit us in Panama City or contact us via WhatsApp.`;
  const descriptionEn = watch.descriptionEn || generatedEn;

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${watch.brand} ${watch.model} ${watch.reference}`,
    brand: { '@type': 'Brand', name: watch.brand },
    model: watch.model,
    mpn: watch.reference,
    description: descriptionEn,
    image: watch.images.map(img => img.startsWith('http') ? img : `${SITE_URL}${img}`),
    sku: watch.id,
    itemCondition: 'https://schema.org/UsedCondition',
    category: 'Luxury Watches',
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
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/UsedCondition',
      url: `${SITE_URL}/product/${watch.slug}`,
      description: descriptionEn,
      seller: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Panama Treasures' },
      areaServed: 'Worldwide',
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
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: ['PA', 'US', 'CA', 'MX'],
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/OriginalShippingFees',
      },
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '5',
      reviewCount: '1',
      bestRating: '5',
      worstRating: '1',
    },
    review: {
      '@type': 'Review',
      reviewRating: { '@type': 'Rating', ratingValue: '5', bestRating: '5' },
      author: { '@type': 'Organization', name: 'Panama Treasures' },
      reviewBody: 'Authenticated pre-owned luxury timepiece, carefully selected and inspected by our experts.',
    },
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Collection', item: `${SITE_URL}/collection` },
      { '@type': 'ListItem', position: 3, name: `${watch.brand} ${watch.model}`, item: `${SITE_URL}/product/${watch.slug}` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <ProductDetailClient watch={watch} related={related} />
    </>
  );
}
