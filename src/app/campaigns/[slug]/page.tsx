import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { campaigns, getCampaignBySlug } from '@/data/campaigns';
import { getWatchBySlug, watches } from '@/data/watches';
import { jewelry } from '@/data/jewelry';
import { CATEGORY_ONE, jewelryTitle } from '@/lib/jewelry-catalog';
import CampaignClient, { type CampaignPieceView } from './CampaignClient';
import { campaignTitles, isHolidayCampaign } from '@/lib/campaign-logic';
import { MERCHANT_RETURN_POLICY, SITE_URL, absolute, brandEntity, watchImages, webPage } from '@/lib/schema';

// One page per `ready` campaign in src/data/campaigns.json (written by the publish job from D1). Nothing else is routable.
export const dynamicParams = false;

// With no campaign at all there would be nothing to prerender, and the Cloudflare Pages build then refuses the route
// ("not configured to run with the Edge Runtime"): production has no campaign until the first publish. So an empty list
// prerenders one slug that can never be a real campaign (real slugs start with a letter or a digit) and that answers 404.
const NO_CAMPAIGN = '__none__';

export async function generateStaticParams() {
  return campaigns.length ? campaigns.map((c) => ({ slug: c.slug })) : [{ slug: NO_CAMPAIGN }];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = getCampaignBySlug(slug);
  if (!c) return { title: { absolute: '404 — Panama Treasures' }, robots: { index: false } };
  const names = campaignTitles(c);
  // The holiday campaign's tab carries the Spanish name, as the shop says it.
  const tabName = isHolidayCampaign(c.slug) ? names.es : names.en || names.es;
  const title = clip(`${tabName} — Panama Treasures`, 60);
  const description = clip(c.subtitleEn || c.introEn[0] || c.subtitleEs || c.introEs[0] || 'A seasonal selection of luxury watches at Panama Treasures, Panama City.', 155);
  const canonical = `/campaigns/${c.slug}`;
  // The hero is the share image only when the shop uploaded one; otherwise the site default applies.
  const hero = c.heroImage ? (c.heroImage.startsWith('http') ? c.heroImage : `${SITE_URL}${c.heroImage}`) : null;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: 'website', siteName: 'Panama Treasures', ...(hero ? { images: [{ url: hero, alt: tabName }] } : {}) },
    twitter: { card: 'summary_large_image', title, description, ...(hero ? { images: [hero] } : {}) },
  };
}

// Panama has no daylight saving: UTC-5 all year.
const panamaDate = (ms: number) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const campaign = getCampaignBySlug(slug);
  if (!campaign) notFound();

  // The pieces as the catalog knows them right now. A piece that is not in the catalog (no photo, removed) is left out.
  const pieces: CampaignPieceView[] = campaign.pieces.flatMap((p) => {
    const w = watches.find((x) => x.id === p.id);
    if (!w) {
      // Second catalog: a jewelry or gem piece (pj-/pg-). Its page is /jewelry/<slug>; a piece with no page yet is shown without a link.
      const j = jewelry.find((x) => x.id === p.id);
      if (!j) return [];
      return [{
        id: j.id, slug: j.slug, brand: '', model: '', reference: j.reference, image: j.image, caseSizeMm: 0, status: j.status,
        catalogPriceUsd: j.priceUsd, priceUsd: p.priceUsd, wasPriceUsd: p.wasPriceUsd,
        jewelry: { titleEs: jewelryTitle(j, 'es'), titleEn: jewelryTitle(j, 'en'), typeEs: CATEGORY_ONE.es[j.category], typeEn: CATEGORY_ONE.en[j.category], detail: [j.material, j.weightG ? `${j.weightG} g` : '', j.stones].filter(Boolean).join(' · ') },
      }];
    }
    return [{
      id: w.id, slug: w.slug, brand: w.brand, model: w.model, reference: w.reference, image: w.images[0] ?? '', caseSizeMm: w.caseSizeMm,
      status: w.status, catalogPriceUsd: w.priceUsd, priceUsd: p.priceUsd, wasPriceUsd: p.wasPriceUsd,
    }];
  });

  const names = campaignTitles(campaign);
  const title = names.en || names.es;
  const description = campaign.subtitleEn || campaign.introEn[0] || campaign.subtitleEs || title;
  const path = `/campaigns/${campaign.slug}`;
  const breadcrumbId = `${SITE_URL}${path}#breadcrumb`;

  // An Offer for each piece that can still be bought. The price is what the shop entered for the campaign (or the catalog
  // price), valid from the start and until the end it set; a date the shop never set is left out, never invented.
  const available = pieces.filter((p) => p.status === 'Available');
  const offerFor = (p: CampaignPieceView) => ({
    '@type': 'Offer',
    price: (p.priceUsd ?? p.catalogPriceUsd).toFixed(2),
    priceCurrency: 'USD',
    availability: 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/UsedCondition',
    url: `${SITE_URL}${p.jewelry ? '/jewelry/' : '/product/'}${p.slug}`,
    // Only a real campaign price has a window; a piece sold at its catalog price is a plain offer.
    ...(p.priceUsd != null && campaign.startsAt != null ? { validFrom: new Date(campaign.startsAt).toISOString() } : {}),
    ...(p.priceUsd != null && campaign.endsAt != null ? { priceValidUntil: panamaDate(campaign.endsAt) } : {}),
    seller: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Panama Treasures' },
    hasMerchantReturnPolicy: MERCHANT_RETURN_POLICY,
  });

  const listSchema = available.length
    ? {
        '@type': 'ItemList',
        '@id': `${SITE_URL}${path}#items`,
        name: title,
        numberOfItems: available.length,
        itemListElement: available.map((p, i) => {
          if (p.jewelry) {
            const j = jewelry.find((x) => x.id === p.id)!;
            return {
              '@type': 'ListItem',
              position: i + 1,
              item: {
                '@type': 'Product',
                '@id': `${SITE_URL}/jewelry/${p.slug}#product`,
                name: p.jewelry.titleEn,
                ...(j.image ? { image: absolute(j.image) } : {}),
                sku: p.id,
                url: `${SITE_URL}/jewelry/${p.slug}`,
                offers: offerFor(p),
              },
            };
          }
          const w = getWatchBySlug(p.slug)!;
          return {
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': 'Product',
              '@id': `${SITE_URL}/product/${p.slug}#product`,
              name: `${p.brand} ${p.model} ${p.reference}`,
              brand: brandEntity(p.brand),
              image: watchImages(w),
              sku: p.id,
              url: `${SITE_URL}/product/${p.slug}`,
              offers: offerFor(p),
            },
          };
        }),
      }
    : null;

  // No Review or AggregateRating here, on purpose (see the product page): the validator fails on either.
  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({ path, name: title, description, type: 'CollectionPage', breadcrumbId }),
    ...(listSchema ? { mainEntity: { '@id': `${SITE_URL}${path}#items` } } : {}),
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: title, item: `${SITE_URL}${path}` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      {listSchema ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...listSchema }) }} /> : null}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <CampaignClient campaign={campaign} pieces={pieces} />
    </>
  );
}
