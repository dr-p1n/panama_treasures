// Shared JSON-LD building blocks.
//
// Every page emits structured data, and before this file each one built its own
// entities by hand — which is how the storefront image ended up pointing at a
// URL that 404s on every page that used it. One definition per entity, one set
// of @ids, so pages reference each other instead of repeating themselves.
//
// scripts/validate-jsonld.py checks the output of all of this against Google's
// required fields, and checks that every image URL it finds actually exists in
// public/. Run it with `npm run test:jsonld` after a build.

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const STORE_ID = `${SITE_URL}/#jewelrystore`;

export function absolute(path: string): string {
  return path.startsWith('http') ? path : `${SITE_URL}${path}`;
}

export interface ImageSpec {
  path: string;
  width: number;
  height: number;
  caption: string;
}

/** The two images that stand for the business itself. Dimensions are the files'. */
export const STOREFRONT_IMAGE: ImageSpec = {
  path: '/images/store-front.jpg',
  width: 2000,
  height: 1500,
  caption: 'The Panama Treasures storefront on Vía Belisario Porras, Panama City',
};

/** The wider street view: the whole shopfront, its sign, and the block it is on. */
export const STREET_IMAGE: ImageSpec = {
  path: '/images/store-front-street.jpg',
  width: 1600,
  height: 1200,
  caption:
    'Panama Treasures seen from Vía Belisario Porras, San Francisco, Panama City',
};

export const OG_IMAGE: ImageSpec = {
  path: '/og-default.jpg',
  width: 1200,
  height: 630,
  caption: 'Panama Treasures — luxury watches, gold and precious stones in Panama City',
};

export function imageObject(spec: ImageSpec, id?: string) {
  return {
    '@type': 'ImageObject',
    ...(id ? { '@id': id } : {}),
    url: absolute(spec.path),
    contentUrl: absolute(spec.path),
    width: spec.width,
    height: spec.height,
    caption: spec.caption,
  };
}

/** An image whose dimensions are not known at build time (catalog photos vary). */
export function simpleImageObject(url: string, caption: string) {
  return {
    '@type': 'ImageObject',
    url: absolute(url),
    contentUrl: absolute(url),
    caption,
  };
}

// Official brand sites, used as `sameAs` so a Brand resolves to one real maker
// rather than a bare string. Only brands whose official domain is certain are
// listed; a wrong identity claim is worse than none, so an unlisted brand simply
// ships without sameAs.
export const BRAND_SAMEAS: Record<string, string> = {
  Cartier: 'https://www.cartier.com',
  'TAG Heuer': 'https://www.tagheuer.com',
  Longines: 'https://www.longines.com',
  Omega: 'https://www.omegawatches.com',
  Rolex: 'https://www.rolex.com',
  Hamilton: 'https://www.hamiltonwatch.com',
  Movado: 'https://www.movado.com',
  'Baume & Mercier': 'https://www.baume-et-mercier.com',
  Bvlgari: 'https://www.bulgari.com',
  Tudor: 'https://www.tudorwatch.com',
  Hublot: 'https://www.hublot.com',
  Montblanc: 'https://www.montblanc.com',
  Mido: 'https://www.midowatches.com',
};

export function brandEntity(name: string) {
  const sameAs = BRAND_SAMEAS[name];
  return { '@type': 'Brand', name, ...(sameAs ? { sameAs } : {}) };
}

export interface WebPageSpec {
  path: string;
  name: string;
  description: string;
  /** WebPage, AboutPage, ContactPage, CollectionPage, ItemPage, CheckoutPage… */
  type?: string;
  image?: ImageSpec;
  /** CSS selectors an assistant should read aloud. Defaults to the page heading. */
  speakable?: string[];
  breadcrumbId?: string;
}

/**
 * The page-level entity. Assistants and AI search parse this to answer "what is
 * this page" without inferring it from markup, and it is the node that ties the
 * page to the site, the business and the breadcrumb trail.
 */
export function webPage({
  path,
  name,
  description,
  type = 'WebPage',
  image = OG_IMAGE,
  speakable = ['h1'],
  breadcrumbId,
}: WebPageSpec) {
  const url = absolute(path);
  return {
    '@type': type,
    '@id': `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: ['es', 'en'],
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': STORE_ID },
    publisher: { '@id': ORG_ID },
    primaryImageOfPage: imageObject(image),
    // dateModified is the build: these pages are regenerated and redeployed on
    // every catalog change, so it is the truth rather than a freshness signal.
    dateModified: new Date().toISOString().slice(0, 10),
    speakable: { '@type': 'SpeakableSpecification', cssSelector: speakable },
    ...(breadcrumbId ? { breadcrumb: { '@id': breadcrumbId } } : {}),
  };
}

/** Wraps a set of entities in one @graph, which is how a page should ship them. */
export function graph(...nodes: unknown[]) {
  return { '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) };
}

// ---------------------------------------------------------------------------
// Content mirroring
//
// The point of the helpers below is that a page's *text* — the sections a
// person reads — is available as structured data, not only its identity. An
// assistant asked "what does Panama Treasures do about authenticity" should be
// able to answer from the graph without parsing the markup.

export interface ContentSection {
  name: string;
  text: string;
  /** CSS selector, when the section is worth reading aloud. */
  cssSelector?: string;
}

/**
 * Mirrors a page's readable sections as WebPageElements hanging off the page
 * entity. `pageId` is the owning page's @id, so each part is addressable.
 */
export function contentParts(pageId: string, sections: ContentSection[]) {
  return sections.map((section, index) => ({
    '@type': 'WebPageElement',
    '@id': `${pageId}-part-${index + 1}`,
    name: section.name,
    text: section.text,
    isPartOf: { '@id': pageId },
    isAccessibleForFree: true,
    ...(section.cssSelector
      ? { speakable: { '@type': 'SpeakableSpecification', cssSelector: [section.cssSelector] } }
      : {}),
  }));
}

/** The main navigation, so the site's shape is stated rather than crawled. */
export const SITE_NAVIGATION = [
  { name: 'Watch Collection', path: '/collection' },
  { name: 'Schedule a Session', path: '/sell-to-us' },
  { name: 'Precious Metals', path: '/precious-metals' },
  { name: 'Services', path: '/services' },
  { name: 'Resources', path: '/resources' },
  { name: 'About', path: '/about' },
  { name: 'FAQ', path: '/faq' },
];

export function siteNavigationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${SITE_URL}/#navigation`,
    name: 'Panama Treasures — main navigation',
    itemListElement: SITE_NAVIGATION.map((item, index) => ({
      '@type': 'SiteNavigationElement',
      position: index + 1,
      name: item.name,
      url: absolute(item.path),
    })),
  };
}

/** How to reach a human, in the shape assistants look for. */
export const CONTACT_POINTS = [
  {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: '+507-6731-3004',
    email: 'info@panamatreasures.com',
    availableLanguage: ['es', 'en'],
    areaServed: ['PA', 'US', 'CA', 'MX'],
    contactOption: 'TollFree',
  },
  {
    '@type': 'ContactPoint',
    contactType: 'sales',
    telephone: '+507-6731-3004',
    availableLanguage: ['es', 'en'],
    areaServed: 'PA',
  },
];

// ---------------------------------------------------------------------------
// Catalog

import type { Watch } from '@/data/watches';

/**
 * A catalog photo with the dimensions the importer measured off the file.
 * scripts/import-catalog-csv.py writes `imageSizes` alongside `images`; the
 * photos are bbox-trimmed per piece, so there is no constant to assume.
 */
export function watchImage(watch: Watch, index = 0) {
  const url = watch.images[index];
  if (!url) return undefined;
  const size = watch.imageSizes?.[index];
  return {
    '@type': 'ImageObject',
    url: absolute(url),
    contentUrl: absolute(url),
    caption: `${watch.brand} ${watch.model} ${watch.reference}`.trim(),
    ...(size ? { width: size[0], height: size[1] } : {}),
    representativeOfPage: index === 0,
  };
}

export function watchImages(watch: Watch) {
  return watch.images.map((_, index) => watchImage(watch, index)).filter(Boolean);
}

/**
 * The return terms exactly as /return-policy states them: seven calendar days
 * from delivery, 30% restocking fee on change of mind, free prepaid label,
 * Panama deliveries. Returns for an undisclosed defect or a failure of
 * authenticity are refunded in full and carry no fee — schema.org has no way to
 * express that second track, so the name says which one this node describes.
 */
export const MERCHANT_RETURN_POLICY = {
  '@type': 'MerchantReturnPolicy',
  '@id': `${SITE_URL}/#returnpolicy`,
  name: 'Change-of-mind returns (defect and authenticity returns are refunded in full)',
  url: `${SITE_URL}/return-policy`,
  applicableCountry: 'PA',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: 7,
  returnMethod: ['https://schema.org/ReturnByMail', 'https://schema.org/ReturnInStore'],
  returnFees: 'https://schema.org/RestockingFees',
  restockingFee: { '@type': 'MonetaryAmount', currency: 'USD', minValue: 0, value: 30 },
  returnShippingFeesAmount: { '@type': 'MonetaryAmount', currency: 'USD', value: 0 },
  refundType: 'https://schema.org/FullRefund',
  inStoreReturnsOffered: true,
};
