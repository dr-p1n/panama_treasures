// Bulk campaign prices, pure (no DOM): the percentage the person types, the price each marked piece would get, and the
// preview that must be seen before anything is applied. Tested with node --test.
//
// A campaign price is only ever "the catalog price minus the percentage the person typed", rounded to a whole dollar.
// The original price shown next to it on the page is the catalog price itself (see originalPrice in campaign-logic.ts),
// so nothing is invented and nothing goes stale if the catalog price changes before the campaign ends.

/** A change bigger than this is highlighted in the preview: a typo (50 instead of 5) must not slip through. */
export const BIG_CHANGE_PCT = 30;

/** "20", "20%", "12,5" -> 20 / 12.5; anything outside 1..90 or not a number -> null. */
export function parsePercent(text) {
  const t = String(text ?? '').trim().replace('%', '').replace(',', '.').trim();
  if (!/^\d{1,2}(\.\d)?$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 90 ? n : null;
}

/** Catalog price less pct percent, rounded to a whole dollar; null when the piece has no catalog price. */
export function discountedPrice(catalogPriceUsd, pct) {
  if (!Number.isFinite(catalogPriceUsd) || catalogPriceUsd <= 0) return null;
  return Math.round(catalogPriceUsd * (1 - pct / 100));
}

/** How much lower `price` is than `was`, as a whole percent (0 when it is not lower). */
export function percentOff(was, price) {
  if (!(was > 0) || price == null || !(price < was)) return 0;
  return Math.round((1 - price / was) * 100);
}

/**
 * The preview for "pct percent off" on the marked pieces. Rows: [{ itemId, label, catalogPriceUsd, priceUsd, status }].
 * A sold piece or one with no catalog price is listed as skipped, with the reason, and never changed.
 * `big` marks a change over BIG_CHANGE_PCT relative to the catalog price.
 */
export function planDiscount(rows, markedIds, pct) {
  const marked = new Set(markedIds);
  return rows.filter((r) => marked.has(r.itemId)).map((r) => {
    if (r.status === 'Sold') return { itemId: r.itemId, label: r.label, skipped: 'vendida' };
    const next = discountedPrice(r.catalogPriceUsd, pct);
    if (next == null) return { itemId: r.itemId, label: r.label, skipped: 'sin precio en el catálogo' };
    return { itemId: r.itemId, label: r.label, catalogPriceUsd: r.catalogPriceUsd, before: r.priceUsd ?? null, priceUsd: next, offPct: percentOff(r.catalogPriceUsd, next), big: pct > BIG_CHANGE_PCT };
  });
}

/** Rows with the plan applied (rows not in the plan are untouched; skipped entries change nothing). The previous price is cleared: the catalog price is the original. */
export function applyPlan(rows, plan) {
  const next = new Map(plan.filter((p) => !p.skipped).map((p) => [p.itemId, p.priceUsd]));
  return rows.map((r) => (next.has(r.itemId) ? { ...r, priceUsd: next.get(r.itemId), wasPriceUsd: null } : r));
}

/** Clear the campaign price (back to the catalog price) on the marked rows. */
export function clearPrices(rows, markedIds) {
  const marked = new Set(markedIds);
  return rows.map((r) => (marked.has(r.itemId) ? { ...r, priceUsd: null, wasPriceUsd: null } : r));
}

/** The whole sellable inventory as campaign rows, by brand then model, skipping pieces already in the campaign. */
export function inventoryRows(inventory, haveIds) {
  const have = new Set(haveIds);
  return inventory
    .filter((i) => !have.has(i.id) && i.status === 'Available' && i.off !== true && i.priceUsd != null)
    .sort((a, b) => `${a.brand} ${a.model} ${a.id}`.localeCompare(`${b.brand} ${b.model} ${b.id}`, 'es'))
    .map((i) => ({ itemId: i.id, priceUsd: null, wasPriceUsd: null, label: i.label, catalogPriceUsd: i.priceUsd, status: i.status, onSite: i.off ? false : null }));
}
