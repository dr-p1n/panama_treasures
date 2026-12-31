// Clientes > Perfiles, D1 side. SELECT only: this file never writes.
const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

const LIST_SQL = {
  cuenta: `SELECT 'cuenta' AS source, id, name, whatsapp, email, vip_client_id AS vipClientId FROM customers WHERE anonymized_at IS NULL ORDER BY id DESC LIMIT 5000`,
  vip: `SELECT 'vip' AS source, id, name, whatsapp, email, NULL AS vipClientId FROM vip_clients ORDER BY id DESC LIMIT 1000`,
  comprador: `SELECT 'comprador' AS source, id, name, whatsapp, '' AS email, vip_client_id AS vipClientId FROM buyers ORDER BY id DESC LIMIT 5000`,
};
export const listPeople = async (db, sources) => (await Promise.all(sources.map((s) => all(db, LIST_SQL[s])))).flat();

export const balanceRow = (db, id) => db.prepare(`SELECT balance, earned_total FROM points_balance WHERE customer_id = ?`).bind(id).first();
export const customerStorePurchases = (db, id) =>
  all(db, `SELECT id, amount_cents, note, status, submitted_at FROM store_purchases WHERE customer_id = ? ORDER BY submitted_at DESC, id DESC LIMIT 100`, id);
export const customerWishlists = (db, id) => all(db,
  `SELECT w.id, w.title, w.status, w.goal_cents, w.created_at,
     (SELECT COALESCE(SUM(c.amount_cents), 0) FROM wishlist_contributions c WHERE c.wishlist_id = w.id AND c.status = 'confirmed') AS received_cents
   FROM wishlists w WHERE w.owner_customer_id = ? ORDER BY w.created_at DESC, w.id DESC LIMIT 100`, id);
export const customerContributions = (db, id) => all(db,
  `SELECT c.id, c.amount_cents, c.status, c.created_at, w.title FROM wishlist_contributions c JOIN wishlists w ON w.id = c.wishlist_id
   WHERE c.contributor_customer_id = ? ORDER BY c.created_at DESC, c.id DESC LIMIT 100`, id);
export const clientPurchases = (db, id) =>
  all(db, `SELECT id, description, bought_on FROM vip_purchases WHERE client_id = ? ORDER BY COALESCE(bought_on, '') DESC, id DESC LIMIT 200`, id);
export const clientInvites = (db, id) => all(db, `SELECT * FROM vip_invites WHERE client_id = ? ORDER BY created_at DESC, id DESC LIMIT 50`, id);
/** The pieces of a buyer's open sales, without prices. */
export const buyerPieces = (db, id) => all(db,
  `SELECT s.item_id, s.sold_at, COALESCE(NULLIF(TRIM(COALESCE(w.brand, '') || ' ' || COALESCE(w.model, '')), ''), j.title_es, c.title_es, s.item_id) AS title
   FROM item_sales s JOIN items i ON i.id = s.item_id
   LEFT JOIN watch_specs w ON w.item_id = i.id LEFT JOIN jewelry_specs j ON j.item_id = i.id LEFT JOIN collectible_specs c ON c.item_id = i.id
   WHERE s.buyer_id = ? AND s.voided_at IS NULL ORDER BY s.sold_at DESC, s.id DESC LIMIT 200`, id);
// Appointments and consultas carry no customer id: the caller keeps the ones whose WhatsApp or e-mail matches.
export const allAppointments = (db) =>
  all(db, `SELECT id, kind, piece, slot_start, name, whatsapp, email, status FROM appointments ORDER BY slot_start DESC, id DESC LIMIT 5000`);
export const allConsultas = (db) =>
  all(db, `SELECT id, product, material, name, contact, status, created_at FROM consulta_shares ORDER BY created_at DESC, id DESC LIMIT 5000`);
