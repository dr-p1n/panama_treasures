import { MetadataRoute } from 'next';
import { watches } from '@/data/watches';
import { getArticlesWithPages } from '@/data/articles';
import { campaigns } from '@/data/campaigns';
import { phaseAt } from '@/lib/campaign-logic';
import { soldWatches } from '@/lib/sold';
import { listedJewelry } from '@/data/jewelry';
import { listedCollectibles } from '@/data/collectibles';

function brandToSlug(brand: string): string {
  return brand
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

  const available = watches.filter(w => w.status === 'Available');

  const watchEntries = available.map(watch => ({
    url: `${base}/product/${watch.slug}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  // Brand landing pages — one per brand with at least one Available piece
  const brandSlugs = Array.from(new Set(available.map(w => brandToSlug(w.brand))));
  const brandEntries = brandSlugs.map(slug => ({
    url: `${base}/watches/${slug}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: 0.85,
  }));

  // Sold pieces stay as a record: the archive and each sold piece's page, at a low priority. Nothing is listed
  // when nothing is sold (the /sold page does not exist then).
  const sold = soldWatches(watches);
  const soldEntries = sold.length
    ? [
        { url: `${base}/sold`, lastModified: new Date(), changeFrequency: 'weekly' as const, priority: 0.5 },
        ...sold.map(w => ({
          url: `${base}/product/${w.slug}`,
          lastModified: w.soldAt ? new Date(w.soldAt) : new Date(),
          changeFrequency: 'yearly' as const,
          priority: 0.3,
        })),
      ]
    : [];

  // Jewelry and gems (the second catalog): nothing is listed until the shop has loaded real pieces.
  const jewelryEntries = listedJewelry.length
    ? [
        { url: `${base}/jewelry`, lastModified: new Date(), changeFrequency: 'daily' as const, priority: 0.85 },
        ...listedJewelry.map(p => ({
          url: `${base}/jewelry/${p.slug}`,
          lastModified: new Date(),
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        })),
      ]
    : [];

  // Collectibles (the third catalog): the same rule as jewelry.
  const collectibleEntries = listedCollectibles.length
    ? [
        { url: `${base}/collectibles`, lastModified: new Date(), changeFrequency: 'daily' as const, priority: 0.85 },
        ...listedCollectibles.map(p => ({
          url: `${base}/collectibles/${p.slug}`,
          lastModified: new Date(),
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        })),
      ]
    : [];

  const articleEntries = getArticlesWithPages().map(a => ({
    url: `${base}/resources/${a.slug}`,
    lastModified: new Date(a.date),
    changeFrequency: 'monthly' as const,
    priority: 0.5,
  }));

  // A campaign page is listed only while it is not over. The sitemap is built at deploy time, so one that ends later stays
  // listed until the next publish; the page itself says it has ended as soon as its end date passes.
  const campaignEntries = campaigns
    .filter(c => phaseAt(c, Date.now()) !== 'ended')
    .map(c => ({
      url: `${base}/campaigns/${c.slug}`,
      lastModified: new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.8,
    }));

  return [
    {
      url: `${base}/`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${base}/collection`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${base}/about`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${base}/services`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    // Consulta digital: the hub and its two consultations (Quilate, Buril). Indexable; the workers.dev demos stay noindex.
    {
      url: `${base}/consulta-digital`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${base}/consulta-digital/quilate`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${base}/consulta-digital/buril`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${base}/appointments`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${base}/sell-to-us`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${base}/precious-metals`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      // The Spanish page for "compro oro" searches; /precious-metals is its English twin.
      url: `${base}/compro-oro-panama`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${base}/resources`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    {
      url: `${base}/faq`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    ...articleEntries,
    ...campaignEntries,
    ...soldEntries,
    ...brandEntries,
    ...watchEntries,
    ...jewelryEntries,
    ...collectibleEntries,
    {
      url: `${base}/privacy-policy`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    ...['terms', 'delivery-policy'].map((slug) => ({
      url: `${base}/${slug}`,
      lastModified: new Date(),
      changeFrequency: 'yearly' as const,
      priority: 0.3,
    })),
    {
      url: `${base}/return-policy`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${base}/cumplimiento`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${base}/arco-rights`,
      lastModified: new Date(),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
}