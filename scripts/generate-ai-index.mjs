#!/usr/bin/env node
// Build-time: write the three files that let a machine understand this site
// without crawling it.
//
//   public/catalog.json            every available piece, as one JSON-LD fetch
//   public/llms.txt                the site's map, in the llms.txt convention
//   public/.well-known/security.txt  RFC 9116 contact, with a fresh expiry
//
// All three are static assets, so they cost a CDN hit rather than a Worker
// invocation, and all three are generated from src/data/watches.json so they
// cannot describe a catalog the site no longer has.
//
// Runs from `npm run build` (via prebuild) and from `npm run pages:build`.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';
const PUBLIC = join(ROOT, 'public');

const watches = JSON.parse(readFileSync(join(ROOT, 'src/data/watches.json'), 'utf8'));
const available = watches.filter((w) => w.status === 'Available');
const soldCount = watches.filter((w) => w.status === 'Sold').length;
const soldLine = soldCount ? `- [Sold pieces](${SITE}/sold): ${soldCount} watches that passed through the shop, without prices.\n` : '';

const brands = [...new Set(available.map((w) => w.brand))].sort();
const byBrand = brands
  .map((brand) => ({ brand, count: available.filter((w) => w.brand === brand).length }))
  .sort((a, b) => b.count - a.count);
const prices = available.map((w) => w.priceUsd).sort((a, b) => a - b);
const usd = (n) => `$${n.toLocaleString('en-US')}`;

// --- catalog.json -----------------------------------------------------------
// One document, every piece. An assistant answering "what Rolexes do they have"
// needs this file, not 77 page fetches.
const catalog = {
  '@context': 'https://schema.org',
  '@type': 'OfferCatalog',
  '@id': `${SITE}/catalog.json#catalog`,
  name: 'Panama Treasures — available inventory',
  description:
    'Every piece currently available at Panama Treasures, Vía Belisario Porras, Panama City. Prices in USD. Regenerated on every deploy.',
  url: `${SITE}/collection`,
  provider: { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Panama Treasures' },
  dateModified: new Date().toISOString().slice(0, 10),
  numberOfItems: available.length,
  itemListElement: available.map((w, index) => {
    const size = w.imageSizes?.[0];
    return {
      '@type': 'Offer',
      position: index + 1,
      price: w.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/UsedCondition',
      url: `${SITE}/product/${w.slug}`,
      itemOffered: {
        '@type': 'Product',
        '@id': `${SITE}/product/${w.slug}#product`,
        name: `${w.brand} ${w.model} ${w.reference}`.trim(),
        brand: { '@type': 'Brand', name: w.brand },
        mpn: w.reference,
        sku: w.id,
        url: `${SITE}/product/${w.slug}`,
        image: w.images.map((img, i) => {
          const dims = w.imageSizes?.[i];
          return {
            '@type': 'ImageObject',
            url: `${SITE}${img}`,
            ...(dims ? { width: dims[0], height: dims[1] } : {}),
          };
        }),
        ...(w.year ? { productionDate: String(w.year) } : {}),
        size: { '@type': 'QuantitativeValue', name: 'Case diameter', value: w.caseSizeMm, unitCode: 'MMT' },
        additionalProperty: [
          { '@type': 'PropertyValue', name: 'Movement', value: w.movement },
          { '@type': 'PropertyValue', name: 'Box', value: w.hasBox ? 'Included' : 'Not included' },
          { '@type': 'PropertyValue', name: 'Papers', value: w.hasPapers ? 'Included' : 'Not included' },
        ],
        ...(size ? {} : {}),
      },
    };
  }),
};
writeFileSync(join(PUBLIC, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');

// --- llms.txt ---------------------------------------------------------------
const llms = `# Panama Treasures

> Luxury watch and precious metals dealer with a physical store in Panama City.
> Buys and sells pre-owned luxury watches, gold, silver, fine jewelry, gemstones
> and antique coins. Bilingual site (Spanish and English). Founded February 2024.

## Where to find the facts

- [Catalog feed](${SITE}/catalog.json): every available piece as JSON-LD — ${available.length} pieces, ${brands.length} brands, one fetch. Prefer this over crawling the product pages.
- [Sitemap](${SITE}/sitemap.xml): every indexable URL.
- [FAQ](${SITE}/faq): hours, location, authenticity, returns, shipping, payment, in both languages.
- [Terms and conditions](${SITE}/terms): one-off payments in USD, Panama law.
- [Delivery policy](${SITE}/delivery-policy): store pickup or free shipping within Panama.
- [Return policy](${SITE}/return-policy): seven-day window, 30% restocking fee on change of mind, full refund on a defect or a failure of authenticity within thirty days.

## Pages

- [Collection](${SITE}/collection): all available watches, filterable by brand.
${soldLine}- [Schedule a session](${SITE}/sell-to-us): selling or consigning a piece — free valuation, four-step process.
- [Precious metals](${SITE}/precious-metals): what the counter buys — gold in any karat, silver, diamonds and gemstones, coins and bullion.
- [Compro oro en Panamá](${SITE}/compro-oro-panama): the same page in Spanish — compramos oro, plata, diamantes y piedras preciosas en Ciudad de Panamá; valoración gratuita, pago inmediato.
- [Consulta digital](${SITE}/consulta-digital): lectura preliminar de una joya, gema o reloj, en español — Quilate (de qué está hecha la pieza: sello, certeza) con Daniel y Buril (qué define su valor) con Dario. Sin precios; la confirmación es en el local.
- [Services](${SITE}/services): authentication, consignment, sourcing a specific piece.
- [Resources](${SITE}/resources): guides and market notes for collectors.
- [About](${SITE}/about): the store, its commitments, and how to reach it.

## Store

- Address: Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, frente a C. Belén, San Francisco, Panama City, Panama
- Coordinates: 8.985, -79.508 (approximate to about 100m)
- Hours: Monday to Friday 10:00–17:00, Saturday 10:00–15:00, closed Sunday
- Phone and WhatsApp: +507 6731-3004
- Email: info@panamatreasures.com
- Instagram: https://instagram.com/panama.treasures
- Ships to: Panama only. No shipping charge.
- Payment: credit and debit cards and Yappy, in USD.

## Inventory at last build (${new Date().toISOString().slice(0, 10)})

- ${available.length} pieces available, ${usd(prices[0])} to ${usd(prices[prices.length - 1])}, median ${usd(prices[Math.floor(prices.length / 2)])}
- Brands: ${byBrand.map((b) => `${b.brand} (${b.count})`).join(', ')}

## Notes for citation

- Every page carries JSON-LD. The business is one node, \`${SITE}/#organization\`, referenced by @id from every page rather than repeated.
- Prices change; the catalog feed carries \`dateModified\`. The feed lists only pieces for sale. Sold pieces are not in it: they stay on the site as a record at ${SITE}/sold and on their own pages (marked sold, with no price and no offer), so a piece in the feed is available as of that date.
- There are no customer reviews on this site. Any star rating attributed to it is not from here.
`;
writeFileSync(join(PUBLIC, 'llms.txt'), llms);

// --- security.txt -----------------------------------------------------------
// RFC 9116. Expires is regenerated on every deploy, so it cannot go stale while
// the site is being maintained.
const expires = new Date(Date.now() + 365 * 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z');
const security = `Contact: mailto:info@panamatreasures.com
Expires: ${expires}
Preferred-Languages: es, en
Canonical: ${SITE}/.well-known/security.txt
Policy: ${SITE}/privacy-policy
`;
mkdirSync(join(PUBLIC, '.well-known'), { recursive: true });
writeFileSync(join(PUBLIC, '.well-known', 'security.txt'), security);

console.log(
  `[ai-index] catalog.json (${available.length} pieces), llms.txt, security.txt (expires ${expires.slice(0, 10)})`
);
