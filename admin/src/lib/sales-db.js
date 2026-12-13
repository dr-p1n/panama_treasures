// Ventas, D1 side: the sale of a piece, its buyer, and the automatic step into the VIP list. See migrations/0028_sales.sql.
import { AUTO_VIP_NOTE, shouldPromote } from './sales.js';

const panamaDay = (ms) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);

export const getSaleRow = (db, itemId) => db.prepare(`SELECT * FROM sales WHERE item_id = ?`).bind(itemId).first();
export const getItemForSale = (db, id) => db.prepare(`SELECT id, kind, status, price_usd, sold_at FROM items WHERE id = ?`).bind(id).first();
export const getBuyerRow = (db, id) => db.prepare(`SELECT * FROM buyers WHERE id = ?`).bind(id).first();

/** The people the team can pick from when recording a sale (newest first), with how many pieces each has bought. */
export const listBuyerRows = async (db) => (await db.prepare(
  `SELECT b.id, b.name, b.whatsapp, b.vip_client_id, (SELECT COUNT(*) FROM sales s WHERE s.buyer_id = b.id) AS sales
   FROM buyers b ORDER BY b.id DESC LIMIT 500`,
).all()).results;

/** Sales rows with the piece's own title (watch: brand + model; jewelry/gem: Spanish title). */
const buyerSales = async (db, buyerId) => (await db.prepare(
  `SELECT s.item_id, s.sold_at, i.kind,
          COALESCE(NULLIF(TRIM(COALESCE(w.brand, '') || ' ' || COALESCE(w.model, '')), ''), j.title_es, s.item_id) AS title
   FROM sales s JOIN items i ON i.id = s.item_id
   LEFT JOIN watch_specs w ON w.item_id = i.id LEFT JOIN jewelry_specs j ON j.item_id = i.id
   WHERE s.buyer_id = ? ORDER BY s.sold_at, s.id`,
).bind(buyerId).all()).results;

async function resolveBuyer(db, buyer, { actor, now }) {
  if (!buyer) return { id: null };
  if ('id' in buyer) return (await getBuyerRow(db, buyer.id)) ? { id: buyer.id } : { err: 'buyer_not_found' };
  if (buyer.whatsapp) {
    const same = await db.prepare(`SELECT id FROM buyers WHERE whatsapp = ? ORDER BY id LIMIT 1`).bind(buyer.whatsapp).first();
    if (same) return { id: same.id };
  }
  const res = await db.prepare(`INSERT INTO buyers (name, whatsapp, created_by, created_at) VALUES (?, ?, ?, ?)`).bind(buyer.name, buyer.whatsapp, actor, now).run();
  return { id: Number(res.meta?.last_row_id) };
}

/**
 * Move the buyer into the VIP list when they reached `after` pieces, and keep their VIP purchases in step with their sales.
 * The VIP row is made with no "consent_on" and a note that says so: the team confirms permission before writing to them.
 * A VIP client with the same WhatsApp that already exists is reused, never duplicated. Returns { promoted, clientId }.
 */
export async function syncVip(db, buyerId, { after, actor, now }) {
  const buyer = await getBuyerRow(db, buyerId);
  if (!buyer) return { promoted: false, clientId: null };
  const sales = await buyerSales(db, buyerId);
  let clientId = buyer.vip_client_id ?? null;
  let promoted = false;
  if (shouldPromote({ salesCount: sales.length, vipClientId: clientId, after })) {
    const same = buyer.whatsapp ? await db.prepare(`SELECT id FROM vip_clients WHERE whatsapp = ? ORDER BY id LIMIT 1`).bind(buyer.whatsapp).first() : null;
    if (same) clientId = same.id;
    else {
      const interests = ['watch', 'jewelry', 'gem'].filter((k) => sales.some((s) => s.kind === k)).join(',');
      const res = await db.prepare(
        `INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, consent_on, created_by, created_at, updated_by, updated_at)
         VALUES (?, ?, ?, '', ?, NULL, ?, ?, ?, ?)`,
      ).bind(buyer.name, buyer.whatsapp, interests, AUTO_VIP_NOTE, actor, now, actor, now).run();
      clientId = Number(res.meta?.last_row_id);
      await db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) VALUES (?, 'created', ?, ?)`).bind(clientId, actor, now).run();
    }
    await db.prepare(`UPDATE buyers SET vip_client_id = ? WHERE id = ?`).bind(clientId, buyerId).run();
    promoted = true;
  }
  if (clientId) {
    const have = new Set((await db.prepare(`SELECT notes FROM vip_purchases WHERE client_id = ? AND notes LIKE 'venta:%'`).bind(clientId).all()).results.map((r) => r.notes));
    for (const s of sales) {
      const tag = `venta:${s.item_id}`;
      if (have.has(tag)) continue;
      await db.batch([
        db.prepare(`INSERT INTO vip_purchases (client_id, description, bought_on, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(clientId, String(s.title).slice(0, 200), panamaDay(s.sold_at), tag, actor, now),
        db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) VALUES (?, 'purchase_added', ?, ?)`).bind(clientId, actor, now),
      ]);
    }
  }
  return { promoted, clientId };
}

/** Save (or change) the sale of a Sold piece. Returns { sale, buyerId, vip } or { err }. */
export async function recordSale(db, { item, amountUsd, buyer, after, actor, now }) {
  const b = await resolveBuyer(db, buyer, { actor, now });
  if (b.err) return { err: b.err };
  await db.prepare(
    `INSERT INTO sales (item_id, buyer_id, amount_usd, sold_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(item_id) DO UPDATE SET buyer_id = excluded.buyer_id, amount_usd = excluded.amount_usd`,
  ).bind(item.id, b.id, amountUsd, item.sold_at ?? now, actor, now).run();
  const vip = b.id ? await syncVip(db, b.id, { after, actor, now }) : { promoted: false, clientId: null };
  return { sale: await getSaleRow(db, item.id), buyerId: b.id, vip };
}

/** The piece is no longer Sold: its sale goes, and so does the VIP purchase line it made (the VIP client stays). */
export async function removeSale(db, itemId) {
  const sale = await getSaleRow(db, itemId);
  if (!sale) return;
  await db.batch([
    db.prepare(`DELETE FROM vip_purchases WHERE notes = ?`).bind(`venta:${itemId}`),
    db.prepare(`DELETE FROM sales WHERE item_id = ?`).bind(itemId),
  ]);
}

// ── Ventas → reporte (read side) and the ad spend the owner types by hand ──
const WEEK_OF = (col) => `date(${col} / 1000 - 18000, 'unixepoch', 'weekday 0', '-6 days')`; // the Monday (Panama time, UTC−5) of the week of a unix-ms column
const noTable = (e) => /no such table/i.test(String(e?.message || e));
/** null when the table is not in this database yet (before migration 0028 / 0020), so the screen says so instead of failing. */
const optional = async (f) => { try { return await f(); } catch (e) { if (noTable(e)) return null; throw e; } };

/** Rows for buildSalesReport. `since` = unix ms of the first week; `firstWeek` = its Monday. Returns null when the sales tables are missing. */
export async function salesReportRows(db, since, firstWeek) {
  return optional(async () => {
    const [sold, newBuyers, ad, lingotes] = await Promise.all([
      db.prepare(`SELECT ${WEEK_OF('i.sold_at')} AS w, i.kind, SUM(COALESCE(s.amount_usd, i.price_usd)) AS usd, COUNT(*) AS n,
                         SUM(s.id IS NULL) AS estimated, SUM(s.id IS NULL OR s.buyer_id IS NULL) AS noBuyer
                    FROM items i LEFT JOIN sales s ON s.item_id = i.id
                   WHERE i.status = 'Sold' AND i.sold_at IS NOT NULL AND i.sold_at >= ? GROUP BY w, i.kind`).bind(since).all(),
      db.prepare(`SELECT ${WEEK_OF('f')} AS w, COUNT(*) AS n FROM (SELECT buyer_id, MIN(sold_at) AS f FROM sales WHERE buyer_id IS NOT NULL GROUP BY buyer_id) WHERE f >= ? GROUP BY w`).bind(since).all(),
      db.prepare(`SELECT week_start AS w, platform, amount_usd AS usd FROM ad_spend WHERE week_start >= ?`).bind(firstWeek).all(),
      optional(() => db.prepare(`SELECT ${WEEK_OF('created_at')} AS w, SUM(amount_cents) AS cents, COUNT(*) AS n FROM gift_cards WHERE source = 'purchase' AND status != 'void' AND created_at >= ? GROUP BY w`).bind(since).all()),
    ]);
    return { sold: sold.results, newBuyers: newBuyers.results, ad: ad.results, lingotes: lingotes ? lingotes.results : [] };
  });
}

/** Everything so far, for the Escritorio: { merchUsd, pieces, lingotesUsd, adUsd }, or null when the tables are missing. */
export async function salesAllTime(db) {
  return optional(async () => {
    const [m, a, g] = await Promise.all([
      db.prepare(`SELECT COALESCE(SUM(COALESCE(s.amount_usd, i.price_usd)), 0) AS merch, COUNT(*) AS pieces FROM items i LEFT JOIN sales s ON s.item_id = i.id WHERE i.status = 'Sold'`).first(),
      db.prepare(`SELECT COALESCE(SUM(amount_usd), 0) AS ad FROM ad_spend`).first(),
      optional(() => db.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS cents FROM gift_cards WHERE source = 'purchase' AND status != 'void'`).first()),
    ]);
    return { merchUsd: Number(m?.merch || 0), pieces: Number(m?.pieces || 0), lingotesUsd: Number(g?.cents || 0) / 100, adUsd: Number(a?.ad || 0) };
  });
}

/** Every platform the owner has typed so far (the columns of the table), alphabetical. */
export const listPlatforms = async (db) => (await optional(async () => (await db.prepare(`SELECT DISTINCT platform FROM ad_spend ORDER BY platform COLLATE NOCASE`).all()).results.map((r) => r.platform))) ?? [];

/** Save one cell (week × platform); a null amount clears it. */
export async function setAdSpend(db, { weekStart, platform, amountUsd, actor, now }) {
  if (amountUsd === null) { await db.prepare(`DELETE FROM ad_spend WHERE week_start = ? AND platform = ?`).bind(weekStart, platform).run(); return; }
  await db.prepare(
    `INSERT INTO ad_spend (week_start, platform, amount_usd, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(week_start, platform) DO UPDATE SET amount_usd = excluded.amount_usd, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).bind(weekStart, platform, amountUsd, actor, now).run();
}
