// D1 queries for Lealtad (points, in-store purchases, certificates, settings). Routes never build SQL. Money is integer cents, dates unix ms.
// The points ledger and the certificate uses are insert-only (triggers in migrations 0019 and 0020): every change of a balance is a new row with a
// reason and who did it. Anything that must not happen twice or overdraw is ONE guarded statement (INSERT ... SELECT ... WHERE) inside a batch.

const CARD_SELECT = `SELECT g.id, g.code, g.amount_cents, COALESCE((SELECT SUM(u.amount_cents) FROM gift_card_uses u WHERE u.gift_card_id = g.id), 0) AS used_cents,
       g.source, g.reward_id, g.status, g.recipient_name, g.recipient_email, g.recipient_whatsapp, g.message, g.owner_customer_id, g.created_at, g.expires_at,
       b.name AS buyer_name, o.name AS owner_name, o.email AS owner_email
  FROM gift_cards g LEFT JOIN customers b ON b.id = g.buyer_customer_id LEFT JOIN customers o ON o.id = g.owner_customer_id`;

const DISCOUNT_SELECT = `SELECT d.id, d.code, d.title, d.amount_cents, d.points_spent, d.status, d.created_at, d.expires_at, d.used_by, d.used_at, d.customer_id,
       c.name AS customer_name, c.email AS customer_email
  FROM store_discounts d LEFT JOIN customers c ON c.id = d.customer_id`;

const event = (db, entity, id, field, actor, at) =>
  db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) VALUES (?, ?, ?, ?, ?)`).bind(entity, String(id), field, actor, at);

// ── settings and rewards ──
export const listSettingRows = async (db) => (await db.prepare(`SELECT key, value FROM loyalty_settings`).all()).results;

export async function saveSettings(db, { sets, clears, actor, now }) {
  const stmts = [];
  for (const [k, v] of Object.entries(sets)) {
    stmts.push(db.prepare(`INSERT INTO loyalty_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
                           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(k, v, actor, now));
    stmts.push(event(db, 'setting', k, k === 'multiplier' ? (v === '2' ? 'multiplier_on' : 'multiplier_off') : 'changed', actor, now));
  }
  for (const k of clears) { stmts.push(db.prepare(`DELETE FROM loyalty_settings WHERE key = ?`).bind(k)); stmts.push(event(db, 'setting', k, 'cleared', actor, now)); }
  if (stmts.length) await db.batch(stmts);
}

export const listRewardRows = async (db) => (await db.prepare(`SELECT id, title, points_cost, amount_cents, active, sort FROM rewards ORDER BY sort, points_cost, id`).all()).results;
export const getRewardRow = (db, id) => db.prepare(`SELECT id, title, points_cost, amount_cents, active, sort FROM rewards WHERE id = ?`).bind(id).first();

export async function createReward(db, r) {
  const res = await db.prepare(`INSERT INTO rewards (title, points_cost, amount_cents, active, sort) VALUES (?, ?, ?, 1, ?)`).bind(r.title, r.pointsCost, r.amountCents, r.sort ?? 0).run();
  return res.meta.last_row_id;
}
export async function updateReward(db, id, p) {
  const sets = []; const args = [];
  if ('title' in p) { sets.push('title = ?'); args.push(p.title); }
  if ('pointsCost' in p) { sets.push('points_cost = ?'); args.push(p.pointsCost); }
  if ('amountCents' in p) { sets.push('amount_cents = ?'); args.push(p.amountCents); }
  if ('active' in p) { sets.push('active = ?'); args.push(p.active ? 1 : 0); }
  if ('sort' in p) { sets.push('sort = ?'); args.push(p.sort); }
  if (!sets.length) return true;
  return (await db.prepare(`UPDATE rewards SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run()).meta.changes === 1;
}

// ── customers ──
const CUSTOMER_SELECT = `SELECT c.id, c.name, c.email, c.whatsapp, c.created_at, c.anonymized_at, COALESCE(b.balance, 0) AS balance, COALESCE(b.earned_total, 0) AS earned_total
  FROM customers c LEFT JOIN points_balance b ON b.customer_id = c.id`;

/** Search by part of the e-mail, name or WhatsApp (2+ characters). Anonymized customers have nothing left to match. */
export async function searchCustomers(db, q, limit = 10) {
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return (await db.prepare(`${CUSTOMER_SELECT} WHERE c.anonymized_at IS NULL AND (c.email LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.whatsapp LIKE ? ESCAPE '\\') ORDER BY c.name, c.email LIMIT ?`)
    .bind(like, like, like, limit).all()).results;
}
export const getCustomer = (db, id) => db.prepare(`${CUSTOMER_SELECT} WHERE c.id = ?`).bind(id).first();
export const listLedger = async (db, customerId, limit = 50) =>
  (await db.prepare(`SELECT id, delta, reason, note, ref, multiplier, created_by, created_at FROM points_ledger WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(customerId, limit).all()).results;
export const listCustomerCards = async (db, customerId, now) =>
  (await db.prepare(`${CARD_SELECT} WHERE g.owner_customer_id = ? OR g.buyer_customer_id = ? ORDER BY g.created_at DESC LIMIT 50`).bind(customerId, customerId).all()).results;

/** A negative adjustment cannot take the balance below zero; both kinds write ONE ledger row with the reason and who did it. */
export async function adjustPoints(db, { customerId, delta, note, actor, now }) {
  const res = await db.batch([
    db.prepare(`INSERT INTO points_ledger (customer_id, delta, reason, ref, note, multiplier, created_by, created_at)
                SELECT ?, ?, 'adjustment', '', ?, 1, ?, ?
                 WHERE EXISTS (SELECT 1 FROM customers WHERE id = ? AND anonymized_at IS NULL)
                   AND (SELECT COALESCE(SUM(delta), 0) FROM points_ledger WHERE customer_id = ?) + ? >= 0`).bind(customerId, delta, note, actor, now, customerId, customerId, delta),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'customer', ?, 'points_adjusted', ?, ? WHERE changes() = 1`).bind(String(customerId), actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── in-store purchases (the team loads, an owner approves) ──
const PURCHASE_SELECT = `SELECT p.*, c.name AS customer_name, c.email AS customer_email, l.delta AS points
  FROM store_purchases p JOIN customers c ON c.id = p.customer_id LEFT JOIN points_ledger l ON l.id = p.ledger_id`;

export async function insertPurchase(db, { customerId, amountCents, note, actor, now }) {
  const res = await db.prepare(`INSERT INTO store_purchases (customer_id, amount_cents, note, status, submitted_by, submitted_at)
                                SELECT ?, ?, ?, 'pending', ?, ? WHERE EXISTS (SELECT 1 FROM customers WHERE id = ? AND anonymized_at IS NULL)`).bind(customerId, amountCents, note, actor, now, customerId).run();
  return res.meta.changes === 1 ? res.meta.last_row_id : null;
}
export const getPurchase = (db, id) => db.prepare(`${PURCHASE_SELECT} WHERE p.id = ?`).bind(id).first();
export const listPurchases = async (db, status, limit = 200) =>
  (await db.prepare(`${PURCHASE_SELECT} ${status ? 'WHERE p.status = ?' : ''} ORDER BY ${status === 'pending' ? 'p.submitted_at ASC' : 'COALESCE(p.decided_at, p.submitted_at) DESC'}, p.id DESC LIMIT ?`).bind(...(status ? [status] : []), limit).all()).results;

/** Approve: ONE batch. The purchase leaves "pending" only if it still was; the ledger row is written only if that happened (and has a unique ref per purchase). */
export async function approvePurchase(db, { purchase, points, multiplier, actor, now }) {
  const ref = `purchase:${purchase.id}`;
  const stmts = [
    db.prepare(`UPDATE store_purchases SET status = 'approved', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`).bind(actor, now, purchase.id),
  ];
  if (points > 0) {
    stmts.push(db.prepare(`INSERT INTO points_ledger (customer_id, delta, reason, ref, note, multiplier, created_by, created_at) SELECT ?, ?, 'purchase', ?, ?, ?, ?, ? WHERE changes() = 1`)
      .bind(purchase.customer_id, points, ref, purchase.note || '', multiplier, actor, now));
    stmts.push(db.prepare(`UPDATE store_purchases SET ledger_id = (SELECT id FROM points_ledger WHERE customer_id = ? AND ref = ?) WHERE id = ? AND status = 'approved' AND ledger_id IS NULL`).bind(purchase.customer_id, ref, purchase.id));
  }
  stmts.push(db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'purchase', ?, 'approved', ?, ? WHERE EXISTS (SELECT 1 FROM store_purchases WHERE id = ? AND status = 'approved' AND decided_at = ? AND decided_by = ?)`)
    .bind(String(purchase.id), actor, now, purchase.id, now, actor));
  const res = await db.batch(stmts);
  return res[0].meta.changes === 1;
}

export async function rejectPurchase(db, { id, reason, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE store_purchases SET status = 'rejected', decided_by = ?, decided_at = ?, reject_reason = ? WHERE id = ? AND status = 'pending'`).bind(actor, now, reason, id),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'purchase', ?, 'rejected', ?, ? WHERE changes() = 1`).bind(String(id), actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── certificates ──
export const getCardByCode = (db, code) => db.prepare(`${CARD_SELECT} WHERE g.code = ?`).bind(code).first();
export const listCards = async (db, limit = 60) => (await db.prepare(`${CARD_SELECT} ORDER BY g.created_at DESC, g.id DESC LIMIT ?`).bind(limit).all()).results;
export const listCardUses = async (db, cardId) => (await db.prepare(`SELECT id, amount_cents, applied_by, note, at FROM gift_card_uses WHERE gift_card_id = ? ORDER BY at DESC, id DESC`).bind(cardId).all()).results;
export const listRecentUses = async (db, limit = 20) =>
  (await db.prepare(`SELECT u.id, u.amount_cents, u.applied_by, u.note, u.at, g.code FROM gift_card_uses u JOIN gift_cards g ON g.id = u.gift_card_id ORDER BY u.at DESC, u.id DESC LIMIT ?`).bind(limit).all()).results;

/**
 * Register a use at the counter (all or part). ONE guarded insert: the card must be active, not expired, and its balance must cover the amount AT THE
 * MOMENT OF WRITING, so two people at two counters cannot spend the same balance twice. `amountCents` null = the whole remaining balance.
 */
export async function useCard(db, { code, amountCents, note, actor, now }) {
  const balance = `g.amount_cents - COALESCE((SELECT SUM(u.amount_cents) FROM gift_card_uses u WHERE u.gift_card_id = g.id), 0)`;
  const res = await db.batch([
    db.prepare(`INSERT INTO gift_card_uses (gift_card_id, amount_cents, applied_by, note, at)
                SELECT g.id, ${amountCents === null ? balance : '?'}, ?, ?, ? FROM gift_cards g
                 WHERE g.code = ? AND g.status = 'active' AND (g.expires_at IS NULL OR g.expires_at > ?) AND ${balance} >= ${amountCents === null ? '1' : '?'}`)
      .bind(...(amountCents === null ? [] : [amountCents]), actor, note, now, code, now, ...(amountCents === null ? [] : [amountCents])),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'gift_card', (SELECT id FROM gift_cards WHERE code = ?), 'used', ?, ? WHERE changes() = 1`).bind(code, actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── lingotes charged outside the site (migration 0039) ──
const OFFSITE_SELECT = `SELECT method, reference, points_pending, created_by, created_at FROM gift_card_offsite`;
/** How a certificate was charged, or null (bought on the site, won, or 0039 not applied to this D1 yet). */
export async function getOffsite(db, cardId) {
  try { return await db.prepare(`${OFFSITE_SELECT} WHERE gift_card_id = ?`).bind(cardId).first(); }
  catch (e) { if (noTable(e)) return null; throw e; }
}
/** The certificate a form already created, or null. Throws `no such table` before 0039: nothing may be created then. */
export const getCardByRequest = (db, requestId) =>
  db.prepare(`SELECT g.id, g.code, g.amount_cents, g.buyer_customer_id, g.recipient_email FROM gift_card_offsite f JOIN gift_cards g ON g.id = f.gift_card_id WHERE f.request_id = ?`).bind(requestId).first();

/**
 * ONE batch: the certificate, how it was charged, and the audit line, all or nothing. Nothing is written when the buyer is gone or this request id
 * already made a card. Returns false then. A taken code throws (UNIQUE) and the caller draws another.
 */
export async function createOffsiteCard(db, o) {
  const res = await db.batch([
    db.prepare(`INSERT INTO gift_cards (code, amount_cents, source, buyer_customer_id, recipient_name, recipient_whatsapp, recipient_email, message, status, created_at, expires_at)
                SELECT ?, ?, 'purchase', c.id, ?, ?, ?, ?, 'active', ?, ? FROM customers c
                 WHERE c.id = ? AND c.anonymized_at IS NULL AND NOT EXISTS (SELECT 1 FROM gift_card_offsite WHERE request_id = ?)`)
      .bind(o.code, o.amountCents, o.recipientName, o.recipientWhatsapp, o.recipientEmail, o.message, o.now, o.expiresAt, o.customerId, o.requestId),
    db.prepare(`INSERT INTO gift_card_offsite (gift_card_id, request_id, method, reference, points_pending, multiplier, created_by, created_at)
                SELECT id, ?, ?, ?, ?, ?, ?, ? FROM gift_cards WHERE code = ? AND changes() = 1`)
      .bind(o.requestId, o.method, o.reference, o.pointsPending, o.multiplier, o.actor, o.now, o.code),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'gift_card', (SELECT gift_card_id FROM gift_card_offsite WHERE request_id = ?), 'created_offsite', ?, ? WHERE changes() = 1`)
      .bind(o.requestId, o.actor, o.now),
  ]);
  return res[0].meta.changes === 1;
}

export const logGiftCardEvent = (db, cardId, field, actor, at) => event(db, 'gift_card', cardId, field, actor, at).run();

export async function voidCard(db, { code, reason, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE gift_cards SET status = 'void' WHERE code = ? AND status = 'active'`).bind(code),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'gift_card', (SELECT id FROM gift_cards WHERE code = ?), 'voided', ?, ? WHERE changes() = 1`).bind(code, `${actor}`, now),
    // a voided certificate that came from a contribution noted by hand stops counting toward its list
    db.prepare(`UPDATE wishlist_contributions SET status = 'failed' WHERE provider = 'offsite' AND gift_card_id = (SELECT id FROM gift_cards WHERE code = ? AND status = 'void')`).bind(code),
  ]);
  return res[0].meta.changes === 1;
}

// ── in-store discounts (DS-XXXX): created by the customer's redemption, applied here, at the counter ──
export const getDiscountByCode = (db, code) => db.prepare(`${DISCOUNT_SELECT} WHERE d.code = ?`).bind(code).first();
export const listDiscounts = async (db, limit = 60) => (await db.prepare(`${DISCOUNT_SELECT} ORDER BY d.created_at DESC, d.id DESC LIMIT ?`).bind(limit).all()).results;
export const listCustomerDiscounts = async (db, customerId) =>
  (await db.prepare(`${DISCOUNT_SELECT} WHERE d.customer_id = ? ORDER BY d.created_at DESC, d.id DESC LIMIT 50`).bind(customerId).all()).results;

/** Apply a discount at the counter, all at once. ONE guarded UPDATE: it must still be 'ready' and not expired AT THE MOMENT OF WRITING, so two counters cannot use it twice. */
export async function useDiscount(db, { code, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE store_discounts SET status = 'used', used_by = ?, used_at = ? WHERE code = ? AND status = 'ready' AND (expires_at IS NULL OR expires_at > ?)`).bind(actor, now, code, now),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'discount', (SELECT id FROM store_discounts WHERE code = ?), 'used', ?, ? WHERE changes() = 1`).bind(code, actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── the dashboard ──
export async function loyaltySummary(db, now) {
  const since = now - 30 * 86_400_000;
  const [pts, cards, pending, customers, recent, discounts] = await Promise.all([
    db.prepare(`SELECT COALESCE(SUM(delta), 0) AS circulating,
                       COALESCE(SUM(CASE WHEN delta > 0 AND created_at >= ? THEN delta ELSE 0 END), 0) AS issued,
                       COALESCE(SUM(CASE WHEN reason = 'redeem' AND created_at >= ? THEN -delta ELSE 0 END), 0) AS redeemed FROM points_ledger`).bind(since, since).first(),
    db.prepare(`SELECT g.amount_cents, g.status, g.source, g.expires_at, COALESCE(u.used, 0) AS used_cents
                  FROM gift_cards g LEFT JOIN (SELECT gift_card_id, SUM(amount_cents) AS used FROM gift_card_uses GROUP BY gift_card_id) u ON u.gift_card_id = g.id`).all(),
    db.prepare(`SELECT COUNT(*) AS n FROM store_purchases WHERE status = 'pending'`).first(),
    db.prepare(`SELECT COUNT(*) AS n FROM customers WHERE anonymized_at IS NULL`).first(),
    db.prepare(`SELECT u.amount_cents, u.applied_by, u.at, g.code FROM gift_card_uses u JOIN gift_cards g ON g.id = u.gift_card_id ORDER BY u.at DESC, u.id DESC LIMIT 5`).all(),
    db.prepare(`SELECT amount_cents, status, expires_at FROM store_discounts`).all(),
  ]);
  return { pts, cards: cards.results, pending: pending?.n || 0, customers: customers?.n || 0, recentUses: recent.results, discounts: discounts.results };
}

// ── wishlists (read-only for the admin: the customer site creates and closes them, the payment webhook confirms the contributions) ──
const noTable = (e) => /no such table/i.test(String(e?.message || e));

/**
 * Every list with its owner and what was raised (confirmed contributions only), open ones first. `ready: false` when migration 0025 is not in this D1 yet,
 * so the tab says so instead of failing.
 */
export async function listWishlists(db, limit = 100) {
  try {
    const [lists, totals] = await Promise.all([
      db.prepare(`SELECT w.id, w.title, w.occasion, w.kind, w.piece_title, w.goal_cents, w.status, w.created_at, w.closed_at, w.goal_notified_at,
                         o.name AS owner_name, o.email AS owner_email,
                         COALESCE(SUM(CASE WHEN k.status = 'confirmed' THEN k.amount_cents END), 0) AS raised_cents,
                         COUNT(CASE WHEN k.status = 'confirmed' THEN 1 END) AS confirmed_n,
                         COUNT(CASE WHEN k.status = 'pending' THEN 1 END) AS pending_n
                    FROM wishlists w JOIN customers o ON o.id = w.owner_customer_id LEFT JOIN wishlist_contributions k ON k.wishlist_id = w.id
                   GROUP BY w.id ORDER BY (w.status = 'open') DESC, w.created_at DESC, w.id DESC LIMIT ?`).bind(limit).all(),
      db.prepare(`SELECT (SELECT COUNT(*) FROM wishlists WHERE status = 'open') AS open_n, (SELECT COUNT(*) FROM wishlists WHERE status = 'closed') AS closed_n,
                         (SELECT COUNT(*) FROM wishlists WHERE goal_cents > 0 AND goal_notified_at IS NOT NULL) AS reached_n,
                         COALESCE((SELECT SUM(amount_cents) FROM wishlist_contributions WHERE status = 'confirmed'), 0) AS raised_cents,
                         (SELECT COUNT(*) FROM wishlist_contributions WHERE status = 'confirmed') AS contributions_n`).first(),
    ]);
    return { ready: true, lists: lists.results, totals };
  } catch (e) {
    if (noTable(e)) return { ready: false, lists: [], totals: null };
    throw e;
  }
}

export const getWishlistRow = (db, id) =>
  db.prepare(`SELECT w.id, w.title, w.status, w.goal_cents, w.owner_customer_id, o.name AS owner_name, o.email AS owner_email, o.anonymized_at AS owner_anonymized_at
                FROM wishlists w JOIN customers o ON o.id = w.owner_customer_id WHERE w.id = ?`).bind(id).first();
export const listWishlistContributions = async (db, id, limit = 100) =>
  (await db.prepare(`SELECT k.id, k.amount_cents, k.provider, k.status, k.message, k.created_at, k.confirmed_at, c.name AS contributor_name, c.email AS contributor_email, f.method, f.reference
                       FROM wishlist_contributions k JOIN customers c ON c.id = k.contributor_customer_id LEFT JOIN gift_card_offsite f ON f.gift_card_id = k.gift_card_id WHERE k.wishlist_id = ? ORDER BY k.created_at DESC, k.id DESC LIMIT ?`).bind(id, limit).all()).results;

export const getContributionByCard = (db, cardId) => db.prepare(`SELECT wishlist_id FROM wishlist_contributions WHERE gift_card_id = ?`).bind(cardId).first();

/**
 * A contribution charged outside the site, in ONE batch: the lingote in the list owner's Bóveda, how it was charged (its points wait in
 * gift_card_offsite, like any lingote charged outside), the contribution, the audit line and the "goal reached" mark. All or nothing. Nothing is
 * written when the list is closed, the contributor is the owner or is gone, or this request id already made a card.
 */
export async function createOffsiteContribution(db, o) {
  const res = await db.batch([
    db.prepare(`INSERT INTO gift_cards (code, amount_cents, source, buyer_customer_id, recipient_name, recipient_whatsapp, recipient_email, message, owner_customer_id, claimed_at, status, created_at, expires_at)
                SELECT ?, ?, 'purchase', c.id, o.name, '', o.email, ?, o.id, ?, 'active', ?, ?
                  FROM wishlists w JOIN customers o ON o.id = w.owner_customer_id JOIN customers c ON c.id = ?
                 WHERE w.id = ? AND w.status = 'open' AND o.anonymized_at IS NULL AND c.anonymized_at IS NULL AND c.id <> o.id
                   AND NOT EXISTS (SELECT 1 FROM gift_card_offsite WHERE request_id = ?)`)
      .bind(o.code, o.amountCents, o.message, o.now, o.now, o.expiresAt, o.customerId, o.wishlistId, o.requestId),
    db.prepare(`INSERT INTO gift_card_offsite (gift_card_id, request_id, method, reference, points_pending, multiplier, created_by, created_at)
                SELECT id, ?, ?, ?, ?, ?, ?, ? FROM gift_cards WHERE code = ? AND changes() = 1`)
      .bind(o.requestId, o.method, o.reference, o.pointsPending, o.multiplier, o.actor, o.now, o.code),
    db.prepare(`INSERT INTO wishlist_contributions (wishlist_id, contributor_customer_id, amount_cents, provider, status, message, gift_card_id, created_at, confirmed_at)
                SELECT ?, buyer_customer_id, amount_cents, 'offsite', 'confirmed', ?, id, ?, ? FROM gift_cards WHERE code = ? AND changes() = 1`)
      .bind(o.wishlistId, o.message, o.now, o.now, o.code),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'gift_card', (SELECT id FROM gift_cards WHERE code = ?), 'created_offsite_wishlist', ?, ? WHERE changes() = 1`)
      .bind(o.code, o.actor, o.now),
    db.prepare(`UPDATE wishlists SET goal_notified_at = ? WHERE id = ? AND goal_notified_at IS NULL AND goal_cents > 0 AND changes() = 1
                   AND (SELECT COALESCE(SUM(amount_cents),0) FROM wishlist_contributions WHERE wishlist_id = ? AND status = 'confirmed') >= goal_cents`)
      .bind(o.now, o.wishlistId, o.wishlistId),
  ]);
  return { made: res[0].meta.changes === 1, goalReachedNow: res[4].meta.changes === 1 };
}

// ── reports (read-only): the weekly table and the customers who received points, see loyalty-reports.js ──
const WEEK_OF = (col) => `date(${col} / 1000 - 18000, 'unixepoch', 'weekday 0', '-6 days')`; // the Monday (Panama time, UTC−5) of the week of a unix-ms column

/** Rows for buildReport. `since` = unix ms when the oldest week starts, `firstWeek` = that Monday. A table missing from this D1 gives null for its column. */
export async function loyaltyReportRows(db, since, firstWeek) {
  const optional = async (f) => { try { return await f(); } catch (e) { if (noTable(e)) return null; throw e; } };
  const [ledger, sold, used, contrib, players] = await Promise.all([
    db.prepare(`SELECT ${WEEK_OF('created_at')} AS w, reason, SUM(CASE WHEN delta > 0 THEN delta ELSE 0 END) AS issued, SUM(CASE WHEN reason = 'redeem' THEN -delta ELSE 0 END) AS redeemed
                  FROM points_ledger WHERE created_at >= ? GROUP BY w, reason`).bind(since).all(),
    db.prepare(`SELECT ${WEEK_OF('created_at')} AS w, SUM(amount_cents) AS cents, COUNT(*) AS n FROM gift_cards WHERE source = 'purchase' AND status != 'void' AND created_at >= ? GROUP BY w`).bind(since).all(),
    db.prepare(`SELECT ${WEEK_OF('at')} AS w, SUM(amount_cents) AS cents FROM gift_card_uses WHERE at >= ? GROUP BY w`).bind(since).all(),
    optional(() => db.prepare(`SELECT ${WEEK_OF('COALESCE(confirmed_at, created_at)')} AS w, SUM(amount_cents) AS cents FROM wishlist_contributions WHERE status = 'confirmed' AND COALESCE(confirmed_at, created_at) >= ? GROUP BY w`).bind(since).all()),
    optional(async () => {
      const [weekly, period] = await Promise.all([
        db.prepare(`SELECT week_start AS w, COUNT(DISTINCT customer_id) AS n FROM game_runs WHERE status = 'accepted' AND week_start >= ? GROUP BY w`).bind(firstWeek).all(),
        db.prepare(`SELECT COUNT(DISTINCT customer_id) AS n FROM game_runs WHERE status = 'accepted' AND week_start >= ?`).bind(firstWeek).first(),
      ]);
      return { weekly: weekly.results, period: Number(period?.n || 0) };
    }),
  ]);
  return {
    ledger: ledger.results, sold: sold.results, used: used.results,
    contrib: contrib ? contrib.results : null, players: players ? players.weekly : null, playersPeriod: players ? players.period : null,
  };
}

/** Customers who received points: first and last time, and the total received, in the order asked. `total` = how many there are (the list is cut at `limit`). */
export async function reportCustomers(db, order, limit = 100) {
  const dir = order === 'recent' ? 'DESC' : 'ASC';
  const [rows, count] = await Promise.all([
    db.prepare(`SELECT c.id, c.name, c.email, MIN(l.created_at) AS first_at, MAX(l.created_at) AS last_at, SUM(l.delta) AS received, COUNT(*) AS n
                  FROM points_ledger l JOIN customers c ON c.id = l.customer_id WHERE l.delta > 0 AND c.anonymized_at IS NULL
                 GROUP BY c.id ORDER BY last_at ${dir}, c.id ${dir} LIMIT ?`).bind(limit).all(),
    db.prepare(`SELECT COUNT(DISTINCT l.customer_id) AS n FROM points_ledger l JOIN customers c ON c.id = l.customer_id WHERE l.delta > 0 AND c.anonymized_at IS NULL`).first(),
  ]);
  return { rows: rows.results, total: Number(count?.n || 0) };
}

/** Online payments a person has to look at. Read only. Money came in (or a provider says so) and no lingote came out, or something does not add up. */
export async function listPaymentsToReview(db) {
  // our order id at the provider: Yappy's event id is "<orderId>:<status>"
  const ref = `CASE WHEN instr(e.event_id, ':') > 0 THEN substr(e.event_id, 1, instr(e.event_id, ':') - 1) ELSE e.event_id END`;
  const events = await db.prepare(`
    SELECT e.outcome AS issue, e.provider, ${ref} AS ref, e.at, COALESCE(p.amount_cents, k.amount_cents) AS amount_cents,
           CASE WHEN p.id IS NOT NULL THEN 'gift_card' WHEN k.id IS NOT NULL THEN 'contribution' END AS kind, c.name, c.email, c.whatsapp
      FROM payment_events e
      LEFT JOIN payments p ON p.id = e.payment_id OR (e.payment_id IS NULL AND p.provider = e.provider AND p.provider_ref = ${ref})
      LEFT JOIN wishlist_contributions k ON e.payment_id IS NULL AND k.provider = e.provider AND k.provider_ref = ${ref}
      LEFT JOIN customers c ON c.id = COALESCE(p.customer_id, k.contributor_customer_id)
     WHERE e.outcome IN ('manual_review', 'amount_mismatch', 'extra_payment')
        OR (e.outcome = 'unknown_order' AND (instr(e.event_id, ':') = 0 OR e.event_id LIKE '%:E')) -- a cancelled or expired notice moved no money
     ORDER BY e.at DESC LIMIT 100`).all();
  const unissued = await db.prepare(`
    SELECT 'no_certificate' AS issue, p.provider, p.provider_ref AS ref, COALESCE(p.confirmed_at, p.created_at) AS at, p.amount_cents, 'gift_card' AS kind, c.name, c.email, c.whatsapp
      FROM payments p JOIN customers c ON c.id = p.customer_id
     WHERE p.status = 'confirmed' AND NOT EXISTS (SELECT 1 FROM gift_cards g WHERE g.payment_id = p.id)
    UNION ALL
    SELECT 'no_certificate', k.provider, k.provider_ref, COALESCE(k.confirmed_at, k.created_at), k.amount_cents, 'contribution', c.name, c.email, c.whatsapp
      FROM wishlist_contributions k JOIN customers c ON c.id = k.contributor_customer_id
     WHERE k.status = 'confirmed' AND k.gift_card_id IS NULL AND k.provider_ref IS NOT NULL
     ORDER BY at DESC LIMIT 100`).all();
  return [...unissued.results, ...events.results].sort((a, b) => b.at - a.at);
}
