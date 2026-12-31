// SQL for campaign measurement: the sale recorded when a piece becomes Sold, Dario's correction of it, the spend lines, and the reads
// the results screens need. The rules (which campaign, what is valid, the numbers) are pure and live in campaign-sales.js.
// Every write is one batch guarded by what the caller read, and leaves a campaign_events line (events outlive a campaign).

const COL = { priceUsd: 'price_usd', campaignId: 'campaign_id', channel: 'channel' };
const EVENT_NAME = { priceUsd: 'sale_price', campaignId: 'sale_campaign', channel: 'sale_channel' };

export const toSale = (r) => r && ({
  id: r.id, itemId: r.item_id, soldAt: r.sold_at, suggestedCampaignId: r.suggested_campaign_id ?? null, campaignId: r.campaign_id ?? null,
  channel: r.channel ?? null, listPriceUsd: r.list_price_usd, priceUsd: r.price_usd, origin: r.origin,
  confirmedAt: r.confirmed_at ?? null, confirmedBy: r.confirmed_by ?? null, voidedAt: r.voided_at ?? null, updatedAt: r.updated_at,
  buyerId: r.buyer_id ?? null, label: r.label ?? null,
});

export const toSpend = (r) => r && ({
  id: r.id, campaignId: r.campaign_id, spentOn: r.spent_on, channel: r.channel, amountCents: r.amount_cents, amountUsd: r.amount_cents / 100,
  note: r.note, createdBy: r.created_by, createdAt: r.created_at, updatedBy: r.updated_by, updatedAt: r.updated_at,
});

// ── Attribution when a piece becomes Sold ──

/** The campaigns that list `itemId` (any status; the pure rule decides which counts): [{ id, status, startsAt, endsAt, priceUsd }]. */
export async function listSaleCandidates(db, itemId) {
  const rows = (await db.prepare(
    `SELECT c.id, c.status, c.starts_at, c.ends_at, ci.price_usd FROM campaigns c JOIN campaign_items ci ON ci.campaign_id = c.id WHERE ci.item_id = ?`,
  ).bind(itemId).all()).results;
  return rows.map((r) => ({ id: r.id, status: r.status, startsAt: r.starts_at, endsAt: r.ends_at, priceUsd: r.price_usd }));
}

/**
 * The statements that keep the sale record in step with the piece's status. They go inside the same batch as the item update, BEFORE it,
 * guarded by the updated_at the caller read (so a concurrent edit makes them no-ops too).
 *   sold === 'set'    a new sale (never a second open one for the piece) with the plan from planSale(), and a 'sale_recorded' line
 *   sold === 'clear'  the open sale is voided (kept as history), with a 'sale_voided' line
 */
export function saleStatements(db, { itemId, seenUpdatedAt, now, actor, sold, plan }) {
  const guard = `EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)`;
  if (sold === 'set' && plan) {
    return [
      db.prepare(
        `INSERT INTO item_sales (item_id, sold_at, suggested_campaign_id, campaign_id, list_price_usd, price_usd, created_by, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard} AND NOT EXISTS (SELECT 1 FROM item_sales WHERE item_id = ? AND voided_at IS NULL)`,
      ).bind(itemId, now, plan.suggestedCampaignId, plan.campaignId, plan.listPriceUsd, plan.priceUsd, actor, now, now, itemId, seenUpdatedAt, itemId),
      db.prepare(
        `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at)
         SELECT s.campaign_id, 'sale_recorded', NULL, json_object('saleId', s.id, 'itemId', s.item_id, 'priceUsd', s.price_usd), ?, ?
         FROM item_sales s WHERE s.item_id = ? AND s.sold_at = ? AND s.voided_at IS NULL AND s.campaign_id IS NOT NULL`,
      ).bind(actor, now, itemId, now),
    ];
  }
  if (sold === 'clear') {
    return [
      db.prepare(
        `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at)
         SELECT COALESCE(s.campaign_id, s.suggested_campaign_id), 'sale_voided', json_object('saleId', s.id, 'itemId', s.item_id, 'priceUsd', s.price_usd), NULL, ?, ?
         FROM item_sales s WHERE s.item_id = ? AND s.voided_at IS NULL AND COALESCE(s.campaign_id, s.suggested_campaign_id) IS NOT NULL AND ${guard}`,
      ).bind(actor, now, itemId, itemId, seenUpdatedAt),
      db.prepare(`UPDATE item_sales SET voided_at = ?, voided_by = ?, updated_at = ? WHERE item_id = ? AND voided_at IS NULL AND ${guard}`)
        .bind(now, actor, now, itemId, itemId, seenUpdatedAt),
      // The VIP purchase line the sale made goes with it (the VIP client stays); see buyers-db.js.
      db.prepare(`DELETE FROM vip_purchases WHERE notes = ? AND ${guard}`).bind(`venta:${itemId}`, itemId, seenUpdatedAt),
    ];
  }
  return [];
}

const SALE_SELECT = `SELECT s.*, COALESCE(w.brand || ' ' || w.model, j.title_es, c.title_es, s.item_id) AS label FROM item_sales s
  LEFT JOIN watch_specs w ON w.item_id = s.item_id LEFT JOIN jewelry_specs j ON j.item_id = s.item_id LEFT JOIN collectible_specs c ON c.item_id = s.item_id`;

/** The open (not voided) sale of a piece, or null. */
export const getOpenSale = async (db, itemId) => toSale(await db.prepare(`${SALE_SELECT} WHERE s.item_id = ? AND s.voided_at IS NULL`).bind(itemId).first());
export const getSale = async (db, id) => toSale(await db.prepare(`${SALE_SELECT} WHERE s.id = ?`).bind(id).first());

/** Is `itemId` listed by campaign `campaignId`? (A sale may only be moved to a campaign that lists the piece.) */
export const campaignListsItem = async (db, campaignId, itemId) =>
  Boolean(await db.prepare(`SELECT 1 AS x FROM campaign_items WHERE campaign_id = ? AND item_id = ?`).bind(campaignId, itemId).first());

/**
 * Apply Dario's correction to an open sale, atomically and guarded by the updated_at the caller read. `changes` is [{ field, old, new }]
 * (priceUsd, campaignId, channel); `buyerId` (when not undefined) sets the buyer (null clears it): it is not money and leaves no event; `confirm` stamps who confirmed and when (once). One campaign_events line per change, under every campaign
 * involved (the one it counted for, the one proposed, the one it moves to). Returns true if it applied.
 */
export async function updateSale(db, { sale, changes, confirm, buyerId, now, actor }) {
  const guard = `EXISTS (SELECT 1 FROM item_sales WHERE id = ? AND updated_at = ? AND voided_at IS NULL)`;
  const stmts = [];
  const event = (campaignId, field, oldV, newV) => db.prepare(
    `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
  ).bind(campaignId, field, oldV, newV, actor, now, sale.id, sale.updatedAt);
  const one = (value) => JSON.stringify({ saleId: sale.id, itemId: sale.itemId, value });
  for (const c of changes) {
    const involved = new Set([sale.campaignId, sale.suggestedCampaignId, c.field === 'campaignId' ? c.new : null].filter(Boolean));
    for (const id of involved) stmts.push(event(id, EVENT_NAME[c.field], one(c.old), one(c.new)));
  }
  const stampConfirm = confirm && sale.confirmedAt == null;
  if (stampConfirm) {
    const id = changes.find((c) => c.field === 'campaignId')?.new ?? sale.campaignId ?? sale.suggestedCampaignId;
    if (id) stmts.push(event(id, 'sale_confirmed', null, one(true)));
  }
  const sets = changes.map((c) => `${COL[c.field]} = ?`);
  const args = changes.map((c) => c.new);
  if (stampConfirm) { sets.push('confirmed_at = ?', 'confirmed_by = ?'); args.push(now, actor); }
  if (buyerId !== undefined) { sets.push('buyer_id = ?'); args.push(buyerId); }
  sets.push('updated_at = ?');
  args.push(now);
  stmts.push(db.prepare(`UPDATE item_sales SET ${sets.join(', ')} WHERE id = ? AND updated_at = ? AND voided_at IS NULL`).bind(...args, sale.id, sale.updatedAt));
  const results = await db.batch(stmts);
  return results[results.length - 1].meta.changes === 1;
}

// ── Spend lines ──

export const listSpendRows = async (db, campaignId) =>
  (await db.prepare(`SELECT * FROM campaign_spend WHERE campaign_id = ? ORDER BY spent_on DESC, id DESC`).bind(campaignId).all()).results.map(toSpend);
export const getSpendRow = async (db, id) => toSpend(await db.prepare(`SELECT * FROM campaign_spend WHERE id = ?`).bind(id).first());

const spendValue = (x) => ({ id: x.id, spentOn: x.spentOn, channel: x.channel, amountUsd: x.amountCents / 100, note: x.note });

/** Add a line and log 'spend_added' in one batch. Returns the new id. */
export async function createSpend(db, { d, now, actor }) {
  const results = await db.batch([
    db.prepare(`INSERT INTO campaign_spend (campaign_id, spent_on, channel, amount_cents, note, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(d.campaignId, d.spentOn, d.channel, d.amountCents, d.note, actor, now, actor, now),
    db.prepare(
      `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at)
       SELECT campaign_id, 'spend_added', NULL, json_object('id', id, 'spentOn', spent_on, 'channel', channel, 'amountUsd', amount_cents / 100.0, 'note', note), ?, ?
       FROM campaign_spend WHERE id = last_insert_rowid()`,
    ).bind(actor, now),
  ]);
  return results[0].meta.last_row_id;
}

/** Change a line (`next` = the full new values) and log 'spend_edited' with the old and new line, guarded by the updated_at the caller read. */
export async function updateSpend(db, { before, next, now, actor }) {
  const guard = `EXISTS (SELECT 1 FROM campaign_spend WHERE id = ? AND updated_at = ?)`;
  const results = await db.batch([
    db.prepare(`INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) SELECT ?, 'spend_edited', ?, ?, ?, ? WHERE ${guard}`)
      .bind(before.campaignId, JSON.stringify(spendValue(before)), JSON.stringify(spendValue({ ...before, ...next })), actor, now, before.id, before.updatedAt),
    db.prepare(`UPDATE campaign_spend SET spent_on = ?, channel = ?, amount_cents = ?, note = ?, updated_by = ?, updated_at = ? WHERE id = ? AND updated_at = ?`)
      .bind(next.spentOn, next.channel, next.amountCents, next.note, actor, now, before.id, before.updatedAt),
  ]);
  return results[1].meta.changes === 1;
}

/** Delete a line for good; the old line stays in the 'spend_deleted' event. Guarded by the updated_at the caller read. */
export async function deleteSpend(db, { before, now, actor }) {
  const guard = `EXISTS (SELECT 1 FROM campaign_spend WHERE id = ? AND updated_at = ?)`;
  const results = await db.batch([
    db.prepare(`INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) SELECT ?, 'spend_deleted', ?, NULL, ?, ? WHERE ${guard}`)
      .bind(before.campaignId, JSON.stringify(spendValue(before)), actor, now, before.id, before.updatedAt),
    db.prepare(`DELETE FROM campaign_spend WHERE id = ? AND updated_at = ?`).bind(before.id, before.updatedAt),
  ]);
  return results[1].meta.changes === 1;
}

export const countCampaignSpend = async (db, campaignId) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM campaign_spend WHERE campaign_id = ?`).bind(campaignId).first()).n;

// ── Reads for the results screens ──

/** Every sale that is not voided (the log computes "other sales of the period" from all of them). */
export const listLiveSales = async (db) =>
  (await db.prepare(`${SALE_SELECT} WHERE s.voided_at IS NULL ORDER BY s.sold_at DESC, s.id DESC`).all()).results.map(toSale);
export const listAllSpend = async (db) => (await db.prepare(`SELECT * FROM campaign_spend`).all()).results.map(toSpend);

const countBy = async (db, sql) => Object.fromEntries((await db.prepare(sql).all()).results.map((r) => [r.campaign_id, r.n]));
export const registrationCounts = (db) => countBy(db, `SELECT campaign_id, COUNT(*) AS n FROM campaign_registrations GROUP BY campaign_id`);
export const whatsappClickCounts = (db) => countBy(db, `SELECT campaign_id, COUNT(*) AS n FROM enquiries WHERE channel = 'campaign' AND campaign_id IS NOT NULL GROUP BY campaign_id`);

/** The money-related history of a campaign (spend and sales lines), newest first. Never shown outside the role that sees money. */
export const listMoneyEvents = async (db, campaignId, limit = 60) =>
  (await db.prepare(
    `SELECT field, old_value, new_value, actor, at FROM campaign_events WHERE campaign_id = ? AND (field LIKE 'spend\\_%' ESCAPE '\\' OR field LIKE 'sale\\_%' ESCAPE '\\') ORDER BY at DESC, id DESC LIMIT ?`,
  ).bind(campaignId, limit).all()).results;

// ── Ventas → reporte semanal (read side) ──
// The same two tables as the campaign log (item_sales, campaign_spend), grouped by the Monday (Panama time, UTC−5) of the week.
const WEEK_OF = (col) => `date(${col} / 1000 - 18000, 'unixepoch', 'weekday 0', '-6 days')`;
const noTable = (e) => /no such table/i.test(String(e?.message || e));
/** null when the table is not in this database (gift_cards before its migration), so the report leaves that column empty instead of failing. */
const optional = async (f) => { try { return await f(); } catch (e) { if (noTable(e)) return null; throw e; } };

/** Rows for buildSalesReport. `since` = unix ms of the first week; `firstWeek` = its Monday ('YYYY-MM-DD'). */
export async function salesReportRows(db, since, firstWeek) {
  const [sold, newBuyers, ad, lingotes] = await Promise.all([
    db.prepare(`SELECT ${WEEK_OF('s.sold_at')} AS w, CASE WHEN i.line = 'collectible' THEN 'collectible' ELSE COALESCE(i.kind, 'watch') END AS sold_kind, SUM(s.price_usd) AS usd, COUNT(*) AS n,
                       SUM(s.origin = 'backfill' OR s.confirmed_at IS NULL) AS estimated, SUM(s.buyer_id IS NULL) AS noBuyer
                  FROM item_sales s LEFT JOIN items i ON i.id = s.item_id
                 WHERE s.voided_at IS NULL AND s.sold_at >= ? GROUP BY w, sold_kind`).bind(since).all(),
    db.prepare(`SELECT ${WEEK_OF('f')} AS w, COUNT(*) AS n FROM (SELECT buyer_id, MIN(sold_at) AS f FROM item_sales WHERE buyer_id IS NOT NULL AND voided_at IS NULL GROUP BY buyer_id) WHERE f >= ? GROUP BY w`).bind(since).all(),
    db.prepare(`SELECT date(spent_on, 'weekday 0', '-6 days') AS w, channel, SUM(amount_cents) / 100.0 AS usd FROM campaign_spend WHERE spent_on >= ? GROUP BY w, channel`).bind(firstWeek).all(),
    optional(() => db.prepare(`SELECT ${WEEK_OF('created_at')} AS w, SUM(amount_cents) AS cents, COUNT(*) AS n FROM gift_cards WHERE source = 'purchase' AND status != 'void' AND created_at >= ? GROUP BY w`).bind(since).all()),
  ]);
  return { sold: sold.results, newBuyers: newBuyers.results, ad: ad.results, lingotes: lingotes ? lingotes.results : [] };
}

/** Everything so far, for the Escritorio: { merchUsd, pieces, lingotesUsd, adUsd }. */
export async function salesAllTime(db) {
  const [m, a, g] = await Promise.all([
    db.prepare(`SELECT COALESCE(SUM(price_usd), 0) AS merch, COUNT(*) AS pieces FROM item_sales WHERE voided_at IS NULL`).first(),
    db.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS cents FROM campaign_spend`).first(),
    optional(() => db.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS cents FROM gift_cards WHERE source = 'purchase' AND status != 'void'`).first()),
  ]);
  return { merchUsd: Number(m?.merch || 0), pieces: Number(m?.pieces || 0), lingotesUsd: Number(g?.cents || 0) / 100, adUsd: Number(a?.cents || 0) / 100 };
}
