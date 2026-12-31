// Compradores, D1 side: the people who bought, and the automatic step into the VIP list. See migrations/0034_buyers.sql.
// The sale itself (price, campaign, channel) is item_sales in sales-db.js; here is only who bought it.
import { AUTO_VIP_NOTE, shouldPromote } from './buyers.js';
import { INTEREST_KINDS } from './vip.js';

const panamaDay = (ms) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);
const vipTag = (itemId) => `venta:${itemId}`;

export const getBuyerRow = (db, id) => db.prepare(`SELECT * FROM buyers WHERE id = ?`).bind(id).first();

/** The people the team can pick from when recording a sale (newest first), with how many pieces each has bought (voided sales do not count). */
export const listBuyerRows = async (db) => (await db.prepare(
  `SELECT b.id, b.name, b.whatsapp, b.vip_client_id, (SELECT COUNT(*) FROM item_sales s WHERE s.buyer_id = b.id AND s.voided_at IS NULL) AS sales
   FROM buyers b ORDER BY b.id DESC LIMIT 500`,
).all()).results;

/** Open sales of a buyer with the piece's own title (watch: brand + model; jewelry, gem and collectible: Spanish title).
 * A collectible is stored as kind 'jewelry' with line 'collectible'; here it is its own kind, so it is not counted as an interest in jewelry. */
const buyerSales = async (db, buyerId) => (await db.prepare(
  `SELECT s.item_id, s.sold_at, CASE WHEN i.line = 'collectible' THEN 'collectible' ELSE i.kind END AS kind,
          COALESCE(NULLIF(TRIM(COALESCE(w.brand, '') || ' ' || COALESCE(w.model, '')), ''), j.title_es, c.title_es, s.item_id) AS title
   FROM item_sales s JOIN items i ON i.id = s.item_id
   LEFT JOIN watch_specs w ON w.item_id = i.id LEFT JOIN jewelry_specs j ON j.item_id = i.id LEFT JOIN collectible_specs c ON c.item_id = i.id
   WHERE s.buyer_id = ? AND s.voided_at IS NULL ORDER BY s.sold_at, s.id`,
).bind(buyerId).all()).results;

/** `buyer` is { id } (must exist) or { name, whatsapp } (the same WhatsApp is the same person). Returns { id } or { err }. */
export async function resolveBuyer(db, buyer, { actor, now }) {
  if ('id' in buyer) return (await getBuyerRow(db, buyer.id)) ? { id: buyer.id } : { err: 'buyer_not_found' };
  if (buyer.whatsapp) {
    const same = await db.prepare(`SELECT id FROM buyers WHERE whatsapp = ? ORDER BY id LIMIT 1`).bind(buyer.whatsapp).first();
    if (same) return { id: same.id };
  }
  const res = await db.prepare(`INSERT INTO buyers (name, whatsapp, created_by, created_at) VALUES (?, ?, ?, ?)`).bind(buyer.name, buyer.whatsapp, actor, now).run();
  return { id: Number(res.meta?.last_row_id) };
}

/** The VIP purchase line a sale made (the VIP client stays). */
export const dropVipLine = (db, itemId) => db.prepare(`DELETE FROM vip_purchases WHERE notes = ?`).bind(vipTag(itemId)).run();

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
      const interests = INTEREST_KINDS.filter((k) => sales.some((s) => s.kind === k)).join(',');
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
      const tag = vipTag(s.item_id);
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
