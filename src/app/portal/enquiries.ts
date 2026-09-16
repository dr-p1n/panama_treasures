import type { Watch } from '@/data/watches';

// Sample enquiry data for the insights module.
//
// IMPORTANT, and said out loud in the UI: this is generated, not measured. The
// `enquiries` table in db/schema.sql has not been created yet (no D1 database,
// no DB binding), so /api/go/whatsapp currently logs nothing. Everything here is
// shaped exactly like a row of that table so the queries behind each KPI are the
// ones that will run once the table exists.
//
// The generator is seeded, so the same numbers come up every time the portal is
// opened — a demo that shuffles its own figures between two people looking at it
// is not a demo of a reporting system.

const SEED = 20260916;
const DAYS = 90;
const DAY_MS = 86_400_000;

export const CHANNELS = ['card', 'product-detail', 'float', 'footer', 'home', 'sell-to-us', 'compare'] as const;
export type Channel = (typeof CHANNELS)[number];

export interface Enquiry {
  id: number;
  itemId: string | null;
  itemSlug: string | null;
  channel: Channel;
  createdAt: number;
  /** null = unknown (the schema's default), 0 = no, 1 = yes */
  sold: 0 | 1 | null;
  soldAt: number | null;
  /** Not in db/schema.sql today — see the note on the retention cards. */
  customerRef: string;
  respondedAt: number | null;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Demand weighting: brand pull first, then price band (cheaper pieces get more
// enquiries per listing), then a bump for pieces that ended up Reserved or Sold.
const BRAND_PULL: Record<string, number> = {
  Rolex: 3.4,
  Cartier: 2.1,
  Omega: 1.9,
  'Tag Heuer': 1.4,
  Hublot: 1.3,
  Bvlgari: 1.1,
  Longines: 0.9,
  Tudor: 1.2,
};

function weightFor(watch: Watch, jitter: number): number {
  const brand = BRAND_PULL[watch.brand] ?? 0.8;
  const priceBand = watch.priceUsd > 12000 ? 0.55 : watch.priceUsd > 5000 ? 0.85 : 1.25;
  const heat = watch.status === 'Sold' ? 1.8 : watch.status === 'Reserved' ? 1.5 : 1;
  return brand * priceBand * heat * (0.6 + jitter * 0.8);
}

export function generateEnquiries(watches: Watch[]): Enquiry[] {
  const random = mulberry32(SEED);
  const now = Date.now();

  const weighted = watches.map((w) => ({ watch: w, weight: weightFor(w, random()) }));
  const total = weighted.reduce((sum, e) => sum + e.weight, 0);

  const pickWatch = (): Watch => {
    let target = random() * total;
    for (const entry of weighted) {
      target -= entry.weight;
      if (target <= 0) return entry.watch;
    }
    return weighted[weighted.length - 1].watch;
  };

  // A small, repeating set of customers: retention only means something if the
  // same person can come back.
  const customers = Array.from({ length: 64 }, (_, i) => `wa-${(1000 + i * 37).toString(36)}`);
  const pickCustomer = (): string => {
    // About a fifth of contacts come from someone who has written before.
    const index = random() < 0.22 ? Math.floor(random() * 26) : Math.floor(random() * customers.length);
    return customers[index];
  };

  const enquiries: Enquiry[] = [];
  let id = 1;

  for (let day = DAYS - 1; day >= 0; day--) {
    const date = new Date(now - day * DAY_MS);
    const weekday = date.getDay();
    // Saturdays run hot, Sundays are closed, and the last fortnight is busier —
    // a flat line reads as fake to anyone who has run a shop.
    const seasonal = 1 + (DAYS - day) / DAYS / 2;
    const weekly = weekday === 0 ? 0.25 : weekday === 6 ? 1.45 : 1;
    const count = Math.round((1.6 + random() * 3.4) * weekly * seasonal);

    for (let n = 0; n < count; n++) {
      const roll = random();
      // Most CTAs carry an item; the footer, home and sell-to-us buttons do not.
      const itemless = roll < 0.16;
      const watch = itemless ? null : pickWatch();
      const channel: Channel = itemless
        ? (['footer', 'home', 'sell-to-us'] as const)[Math.floor(random() * 3)]
        : (['card', 'product-detail', 'product-detail', 'float', 'compare'] as const)[
            Math.floor(random() * 5)
          ];

      // Shop hours, not round the clock.
      const at = new Date(date);
      at.setHours(9 + Math.floor(random() * 11), Math.floor(random() * 60), 0, 0);
      const createdAt = at.getTime();

      // Reply latency: most within the hour, a tail that runs into the next day,
      // and a slice that never got answered at all.
      const answered = random() > 0.11;
      const respondedAt = answered
        ? createdAt + Math.round((random() ** 2) * 26 * 3600_000) + 4 * 60_000
        : null;

      let sold: 0 | 1 | null = null;
      let soldAt: number | null = null;
      if (answered && watch) {
        const closeChance = watch.status === 'Sold' ? 0.42 : watch.status === 'Reserved' ? 0.22 : 0.07;
        if (random() < closeChance) {
          sold = 1;
          soldAt = createdAt + Math.round((1 + random() ** 2 * 20) * DAY_MS);
          if (soldAt > now) {
            // Still open rather than a sale dated in the future.
            sold = null;
            soldAt = null;
          }
        } else if (random() < 0.5) {
          sold = 0;
        }
      }

      enquiries.push({
        id: id++,
        itemId: watch?.id ?? null,
        itemSlug: watch?.slug ?? null,
        channel,
        createdAt,
        sold,
        soldAt,
        customerRef: pickCustomer(),
        respondedAt,
      });
    }
  }

  return enquiries.sort((a, b) => a.createdAt - b.createdAt);
}

export interface DailyPoint {
  day: number;
  count: number;
  sold: number;
}

export interface Kpis {
  total: number;
  withItem: number;
  answered: number;
  unanswered: number;
  medianReplyMinutes: number | null;
  sold: number;
  resolved: number;
  conversionRate: number | null;
  medianDaysToSale: number | null;
  revenue: number;
  repeatCustomers: number;
  customers: number;
  buyers: number;
  averageBuyerValue: number | null;
  daily: DailyPoint[];
  byChannel: { channel: Channel; count: number }[];
  topItems: { watch: Watch; count: number; sold: number }[];
  byBrand: { brand: string; listings: number; enquiries: number; sold: number; stockValue: number }[];
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeKpis(enquiries: Enquiry[], watches: Watch[], windowDays: number): Kpis {
  const now = Date.now();
  const from = now - windowDays * DAY_MS;
  const rows = enquiries.filter((e) => e.createdAt >= from);
  const byId = new Map(watches.map((w) => [w.id, w]));

  const answered = rows.filter((e) => e.respondedAt !== null);
  const sold = rows.filter((e) => e.sold === 1);
  const resolved = rows.filter((e) => e.sold !== null);

  const daily: DailyPoint[] = [];
  for (let day = windowDays - 1; day >= 0; day--) {
    const start = new Date(now - day * DAY_MS).setHours(0, 0, 0, 0);
    const end = start + DAY_MS;
    const inDay = rows.filter((e) => e.createdAt >= start && e.createdAt < end);
    daily.push({
      day: start,
      count: inDay.length,
      sold: inDay.filter((e) => e.sold === 1).length,
    });
  }

  const channelCounts = new Map<Channel, number>();
  for (const row of rows) channelCounts.set(row.channel, (channelCounts.get(row.channel) ?? 0) + 1);

  const itemCounts = new Map<string, { count: number; sold: number }>();
  for (const row of rows) {
    if (!row.itemId) continue;
    const entry = itemCounts.get(row.itemId) ?? { count: 0, sold: 0 };
    entry.count += 1;
    if (row.sold === 1) entry.sold += 1;
    itemCounts.set(row.itemId, entry);
  }

  const topItems = [...itemCounts.entries()]
    .map(([itemId, entry]) => ({ watch: byId.get(itemId), ...entry }))
    .filter((entry): entry is { watch: Watch; count: number; sold: number } => Boolean(entry.watch))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const brands = new Map<string, { listings: number; enquiries: number; sold: number; stockValue: number }>();
  for (const watch of watches) {
    const entry = brands.get(watch.brand) ?? { listings: 0, enquiries: 0, sold: 0, stockValue: 0 };
    entry.listings += 1;
    if (watch.status === 'Available') entry.stockValue += watch.priceUsd;
    brands.set(watch.brand, entry);
  }
  for (const row of rows) {
    const watch = row.itemId ? byId.get(row.itemId) : undefined;
    if (!watch) continue;
    const entry = brands.get(watch.brand)!;
    entry.enquiries += 1;
    if (row.sold === 1) entry.sold += 1;
  }

  const customerTotals = new Map<string, number>();
  for (const row of rows) customerTotals.set(row.customerRef, (customerTotals.get(row.customerRef) ?? 0) + 1);
  const buyers = new Set(sold.map((row) => row.customerRef));

  const revenue = sold.reduce((sum, row) => {
    const watch = row.itemId ? byId.get(row.itemId) : undefined;
    return sum + (watch?.priceUsd ?? 0);
  }, 0);

  return {
    total: rows.length,
    withItem: rows.filter((e) => e.itemId).length,
    answered: answered.length,
    unanswered: rows.length - answered.length,
    medianReplyMinutes: median(answered.map((e) => (e.respondedAt! - e.createdAt) / 60000)),
    sold: sold.length,
    resolved: resolved.length,
    conversionRate: resolved.length ? sold.length / resolved.length : null,
    medianDaysToSale: median(sold.map((e) => (e.soldAt! - e.createdAt) / DAY_MS)),
    revenue,
    customers: customerTotals.size,
    repeatCustomers: [...customerTotals.values()].filter((n) => n > 1).length,
    buyers: buyers.size,
    // Per buyer, not per contact: dividing by everyone who ever wrote in reads
    // as a customer value figure but is really a conversion figure in disguise.
    averageBuyerValue: buyers.size ? revenue / buyers.size : null,
    daily,
    byChannel: [...channelCounts.entries()]
      .map(([channel, count]) => ({ channel, count }))
      .sort((a, b) => b.count - a.count),
    topItems,
    byBrand: [...brands.entries()]
      .map(([brand, entry]) => ({ brand, ...entry }))
      .sort((a, b) => b.enquiries - a.enquiries)
      .slice(0, 8),
  };
}
