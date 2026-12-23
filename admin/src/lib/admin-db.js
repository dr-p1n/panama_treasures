// D1 queries for the admin. All SQL lives in this file; routes never build SQL.
import { emailColumns } from './vip-email.js';
import { jewelToEntry, vipRef } from './vip.js';
import { saleStatements } from './sales-db.js';
import { yearNum } from './collectibles.js';

/** The active admin_users row for an email, or null. */
export const getAdminUser = (db, email) =>
  db.prepare(`SELECT id, email, name, role, active FROM admin_users WHERE email = ? AND active = 1`).bind(email).first();

// ── Inventory ──
const ITEM_SELECT = `SELECT i.id, i.slug, i.kind, i.status, i.price_usd, i.sort_order, i.created_at, i.updated_at, i.sold_at,
       w.brand, w.model, w.reference, w.movement, w.case_size_mm, w.has_box, w.has_papers, w.material, i.location_id, i.shop_code,
       p.key AS photo_key, p.uploaded_at AS photo_at, b.key AS photo_back_key, b.uploaded_at AS photo_back_at,
       sd.key AS photo_side_key, sd.uploaded_at AS photo_side_at, dt.key AS photo_detail_key, dt.uploaded_at AS photo_detail_at
  FROM items i JOIN watch_specs w ON w.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id LEFT JOIN item_photos_back b ON b.item_id = i.id
  LEFT JOIN item_photos_side sd ON sd.item_id = i.id LEFT JOIN item_photos_detail dt ON dt.item_id = i.id`;

export const listWatchRows = async (db) => (await db.prepare(`${ITEM_SELECT} WHERE i.kind = 'watch' ORDER BY i.sort_order, i.id`).all()).results;
export const getWatchRow = (db, id) => db.prepare(`${ITEM_SELECT} WHERE i.kind = 'watch' AND i.id = ?`).bind(id).first();

/** meta rows as { key: value } for the given keys. */
export async function getMeta(db, keys) {
  const { results } = await db.prepare(`SELECT key, value FROM meta WHERE key IN (${keys.map(() => '?').join(',')})`).bind(...keys).all();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}
export const setMeta = (db, key, value) =>
  db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, String(value)).run();

export const listEvents = async (db, itemId, limit = 25) =>
  (await db.prepare(`SELECT id, field, old_value, new_value, actor, at FROM item_events WHERE item_id = ? ORDER BY at DESC, id DESC LIMIT ?`).bind(itemId, limit).all()).results;

/** The four statements of a new piece (see createWatch); an approval adds a `guard` ({ sql, args }) so the insert only happens while its draft is pending. */
export function watchStatements(db, { d, now, actor, guard = null }) {
  return [
    db.prepare(
      `INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at, sold_at)
       SELECT 'pt-' || printf('%03d', MAX(COALESCE(MAX(CAST(substr(id, 4) AS INTEGER)), 0), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'item_seq_floor'), 0)) + 1), 'watch', ?, ?, ?,
              COALESCE((SELECT MAX(sort_order) FROM items), 0) + 1, ?, ?, ?
       FROM items WHERE id GLOB 'pt-[0-9]*'${guard ? ` HAVING ${guard.sql}` : ''}`,
    ).bind(d.slug, d.status, d.priceUsd, now, now, d.status === 'Sold' ? now : null, ...(guard ? guard.args : [])),
    db.prepare(
      `INSERT INTO watch_specs (item_id, brand, model, reference, movement, case_size_mm, has_box, has_papers, material)
       SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM items WHERE slug = ?`,
    ).bind(d.brand, d.model, d.reference, d.movement, d.caseSizeMm, d.hasBox ? 1 : 0, d.hasPapers ? 1 : 0, d.material || '', d.slug),
    db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'created', NULL, slug, ?, ? FROM items WHERE slug = ?`).bind(actor, now, d.slug),
    db.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now)),
  ];
}

/**
 * Create a watch. The id is the next free `pt-NNN` and the sort order the next free position, both taken inside the insert so two
 * creators cannot collide; ids and slugs are never reused (a sold piece keeps its row). Returns the new id, or null when the slug exists.
 * One batch = one transaction: the item, its specs, the 'created' event and meta.last_change_at land together or not at all.
 */
export async function createWatch(db, { d, now, actor }) {
  try {
    await db.batch(watchStatements(db, { d, now, actor }));
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY/i.test(String(err?.message || err))) return null;
    throw err;
  }
  return (await db.prepare(`SELECT id FROM items WHERE slug = ?`).bind(d.slug).first())?.id ?? null;
}

// A piece may be deleted only if a person made it in the panel (its 'created' event is not the seed script's) and no campaign lists it.
const DELETABLE_SQL = `AND NOT EXISTS (SELECT 1 FROM campaign_items c WHERE c.item_id = i.id)
  AND EXISTS (SELECT 1 FROM item_events e WHERE e.item_id = i.id AND e.field = 'created' AND e.actor <> 'seed')`;

/**
 * Delete a piece that never reached the site (an owner's cleanup of a test or a mistake). Allowed only while it is Available, made in the
 * panel (not seeded), not in a campaign and unchanged since the caller read it (`seenUpdatedAt`); the route has already checked it is
 * not on the published snapshot.
 * One batch = one transaction: the 'deleted' event, the id floor and the delete land together or not at all.
 * The floor (meta.item_seq_floor) keeps the next `pt-NNN` above the deleted one, so an id is never handed out twice. The event stays
 * (item_events is not a foreign key); watch_specs and item_photos go with the item (ON DELETE CASCADE).
 * Returns true when a row was deleted.
 */
export async function deleteWatch(db, { id, seenUpdatedAt, now, actor }) {
  const guard = `FROM items i WHERE i.id = ? AND i.updated_at = ? AND i.status = 'Available' ${DELETABLE_SQL}`;
  const args = [id, seenUpdatedAt];
  const res = await db.batch([
    db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT i.id, 'deleted', i.slug, NULL, ?, ? ${guard}`).bind(actor, now, ...args),
    db.prepare(
      `INSERT INTO meta (key, value)
       SELECT 'item_seq_floor', CAST(MAX(CAST(substr(i.id, 4) AS INTEGER), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'item_seq_floor'), 0)) AS TEXT) ${guard}
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).bind(...args),
    db.prepare(`DELETE FROM items AS i WHERE i.id = ? AND i.updated_at = ? AND i.status = 'Available' ${DELETABLE_SQL}`).bind(...args),
  ]);
  return res[2].meta.changes === 1;
}

export const itemInCampaign = async (db, id) => Boolean(await db.prepare(`SELECT 1 AS x FROM campaign_items WHERE item_id = ? LIMIT 1`).bind(id).first());
export const madeInPanel = async (db, id) =>
  Boolean(await db.prepare(`SELECT 1 AS x FROM item_events WHERE item_id = ? AND field = 'created' AND actor <> 'seed' LIMIT 1`).bind(id).first());

// ── Brand names (migration 0020): how the site spells each brand ──
export const listBrandNames = async (db) => (await db.prepare(`SELECT key, display, enabled, country, updated_at, updated_by FROM brand_names ORDER BY key`).all()).results;

/** Every watch brand as typed, one entry per piece in the inventory and per row waiting in Por aprobar: what the list is completed from. */
export async function listBrandUses(db) {
  const [pieces, waiting] = await Promise.all([
    db.prepare(`SELECT w.brand FROM watch_specs w JOIN items i ON i.id = w.item_id WHERE i.kind = 'watch'`).all(),
    db.prepare(`SELECT brand FROM catalog_drafts WHERE status = 'pending'`).all(),
  ]);
  return [...pieces.results.map((r) => ({ brand: r.brand, pending: false })), ...waiting.results.map((r) => ({ brand: r.brand, pending: true }))];
}

/**
 * The keys of the brands switched off, for the "marca fuera del catálogo" warning. When the list cannot be read (migration 0020 / 0021 not applied
 * yet) the answer is the list the code started with, so the panel keeps working through a deploy.
 */
export async function disabledBrandKeys(db, fallback) {
  try {
    return new Set((await db.prepare(`SELECT key FROM brand_names WHERE enabled = 0`).all()).results.map((r) => r.key));
  } catch (err) {
    if (/no such (table|column)/i.test(String(err?.message || err))) return new Set(fallback);
    throw err;
  }
}

/** Add or change a brand's display name and whether it is sold (`enabled` null keeps it; a new brand starts on), and mark the catalog changed so the next Publicar carries it. */
export async function setBrandName(db, { key, display, enabled = null, country, now, actor }) {
  const on = enabled === null ? null : enabled ? 1 : 0;
  const keepCountry = country === undefined ? 1 : 0; // undefined keeps the country, null clears it, a code sets it
  await db.batch([
    db.prepare(`INSERT INTO brand_names (key, display, enabled, country, updated_at, updated_by) VALUES (?, ?, COALESCE(?, 1), ?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET display = excluded.display, enabled = COALESCE(?, brand_names.enabled),
                  country = CASE WHEN ? = 1 THEN brand_names.country ELSE excluded.country END, updated_at = excluded.updated_at, updated_by = excluded.updated_by`).bind(key, display, on, country ?? null, now, actor, on, keepCountry),
    db.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now)),
  ]);
  return db.prepare(`SELECT key, display, enabled, country, updated_at, updated_by FROM brand_names WHERE key = ?`).bind(key).first();
}

/** Remove a brand's entry (it falls back to its name in title case). True when there was one. */
export async function deleteBrandName(db, { key, now }) {
  const r = await db.prepare(`DELETE FROM brand_names WHERE key = ?`).bind(key).run();
  if (r.meta.changes !== 1) return false;
  await db.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now)).run();
  return true;
}

// ── Catalog drafts (the approval queue, migration 0011) ──
const DRAFT_COLUMNS = `id, status, source, batch, batch_label, slug, brand, model, reference, movement, case_size_mm, has_box, has_papers, material,
  price_usd, item_status, photo_key, photo_ext, photo_bytes, photo_back_key, photo_back_ext, photo_back_bytes,
  photo_side_key, photo_side_ext, photo_side_bytes, photo_detail_key, photo_detail_ext, photo_detail_bytes, submitted_by, submitted_at, decided_by, decided_at, reject_reason, item_id`;

export const getDraftRow = (db, id) => db.prepare(`SELECT ${DRAFT_COLUMNS} FROM catalog_drafts WHERE id = ?`).bind(id).first();

/** Pending rows (oldest first) plus the most recent decided ones, for the queue screen. */
export async function listDraftRows(db, { decidedLimit = 50 } = {}) {
  const pending = (await db.prepare(`SELECT ${DRAFT_COLUMNS} FROM catalog_drafts WHERE status = 'pending' ORDER BY submitted_at, id`).all()).results;
  const decided = (await db.prepare(`SELECT ${DRAFT_COLUMNS} FROM catalog_drafts WHERE status <> 'pending' ORDER BY COALESCE(decided_at, submitted_at) DESC, id DESC LIMIT ?`).bind(decidedLimit).all()).results;
  return { pending, decided };
}

export async function countPendingDrafts(db) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM catalog_drafts WHERE status = 'pending'`).first())?.n || 0;
}

/** Slugs (from `slugs`) that already belong to a catalog piece or wait in the queue: { items: Set, pending: Set }. D1 allows 100 bound values a statement. */
export async function takenSlugs(db, slugs) {
  const out = { items: new Set(), pending: new Set() };
  for (let i = 0; i < slugs.length; i += 80) {
    const part = slugs.slice(i, i + 80);
    const marks = part.map(() => '?').join(',');
    for (const r of (await db.prepare(`SELECT slug FROM items WHERE slug IN (${marks})`).bind(...part).all()).results) out.items.add(r.slug);
    for (const r of (await db.prepare(`SELECT slug FROM catalog_drafts WHERE status = 'pending' AND slug IN (${marks})`).bind(...part).all()).results) out.pending.add(r.slug);
  }
  return out;
}

/**
 * Queue validated pieces as pending drafts. Each insert is skipped (not failed) when the slug is a catalog piece or already pending,
 * so a race between two submitters costs a row, not the whole file. Returns the draft id per piece, in order: a number, or null when skipped.
 * Statements go in chunks of 100; every row is independent, so a chunk boundary loses nothing.
 */
export async function insertDrafts(db, { pieces, source, batch, label, actor, now }) {
  const ids = [];
  for (let i = 0; i < pieces.length; i += 100) {
    const chunk = pieces.slice(i, i + 100);
    const results = await db.batch(chunk.map((d) => db.prepare(
      `INSERT INTO catalog_drafts (status, source, batch, batch_label, slug, brand, model, reference, movement, case_size_mm, has_box, has_papers, material,
                                   price_usd, item_status, submitted_by, submitted_at)
       SELECT 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM items WHERE slug = ?)
       ON CONFLICT DO NOTHING`,
    ).bind(source, batch, label, d.slug, d.brand, d.model, d.reference, d.movement, d.caseSizeMm, d.hasBox ? 1 : 0, d.hasPapers ? 1 : 0, d.material || '',
      d.priceUsd, d.status, actor, now, d.slug)));
    for (const r of results) ids.push(r.meta.changes === 1 ? r.meta.last_row_id : null);
  }
  return ids;
}

/** The draft columns of each photo of a watch (`<prefix>_key`, `_ext`, `_bytes`). */
const DRAFT_PHOTO_PREFIX = { front: 'photo', back: 'photo_back', side: 'photo_side', detail: 'photo_detail' };

/** Attach (or replace) one photo (front, back, side or detail) of a pending draft. False when the draft is not pending any more. */
export async function setDraftPhoto(db, { id, key, ext, bytes, side = 'front' }) {
  const col = DRAFT_PHOTO_PREFIX[side];
  const r = await db.prepare(`UPDATE catalog_drafts SET ${col}_key = ?, ${col}_ext = ?, ${col}_bytes = ? WHERE id = ? AND status = 'pending'`).bind(key, ext, bytes, id).run();
  return r.meta.changes === 1;
}

/** Close a pending draft without creating a piece: 'rejected' (an owner, with a reason) or 'withdrawn' (its submitter or an owner). */
export async function closeDraft(db, { id, status, reason = '', actor, now }) {
  const r = await db.prepare(
    `UPDATE catalog_drafts SET status = ?, reject_reason = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`,
  ).bind(status, reason, actor, now, id).run();
  return r.meta.changes === 1;
}

/**
 * Approve one pending draft: create the piece (the same insert as "Nueva pieza"), copy the draft's photo into item_photos, record who
 * submitted and who approved, and close the draft, all in one batch. The insert is guarded by "this draft is still pending", so two
 * owners approving at once create one piece. Returns { ok: true, itemId } or { ok: false, code } ('not_pending' | 'slug_taken').
 */
export async function approveDraft(db, { draft, now, actor }) {
  const piece = {
    slug: draft.slug, brand: draft.brand, model: draft.model, reference: draft.reference || '', movement: draft.movement,
    caseSizeMm: draft.case_size_mm, hasBox: Boolean(draft.has_box), hasPapers: Boolean(draft.has_papers), material: draft.material || '', priceUsd: draft.price_usd, status: draft.item_status,
  };
  const bySlug = `FROM items WHERE slug = ?`;
  const after = [];
  if (draft.photo_key) {
    after.push(db.prepare(`INSERT OR IGNORE INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) SELECT id, ?, ?, ?, ?, ? ${bySlug}`)
      .bind(draft.photo_key, draft.photo_ext, draft.photo_bytes ?? 0, now, draft.submitted_by, draft.slug));
    after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'photo', NULL, ?, ?, ? ${bySlug}`)
      .bind(draft.photo_key, draft.submitted_by, now, draft.slug));
  }
  for (const side of ['back', 'side', 'detail']) {
    const pre = DRAFT_PHOTO_PREFIX[side];
    if (!draft[`${pre}_key`]) continue;
    after.push(db.prepare(`INSERT OR IGNORE INTO ${PHOTO_SIDE[side].table} (item_id, key, ext, bytes, uploaded_at, uploaded_by) SELECT id, ?, ?, ?, ?, ? ${bySlug}`)
      .bind(draft[`${pre}_key`], draft[`${pre}_ext`], draft[`${pre}_bytes`] ?? 0, now, draft.submitted_by, draft.slug));
    after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, ?, NULL, ?, ?, ? ${bySlug}`)
      .bind(PHOTO_SIDE[side].field, draft[`${pre}_key`], draft.submitted_by, now, draft.slug));
  }
  after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'submitted_by', NULL, ?, ?, ? ${bySlug}`)
    .bind(`draft:${draft.id}`, draft.submitted_by, draft.submitted_at, draft.slug));
  after.push(db.prepare(
    `UPDATE catalog_drafts SET status = 'approved', decided_by = ?, decided_at = ?, item_id = (SELECT id ${bySlug})
     WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 ${bySlug})`,
  ).bind(actor, now, draft.slug, draft.id, draft.slug));
  const update = after.length - 1; // the draft UPDATE is the last of `after`
  const base = watchStatements(db, {
    d: piece, now, actor,
    guard: { sql: `EXISTS (SELECT 1 FROM catalog_drafts WHERE id = ? AND status = 'pending')`, args: [draft.id] },
  });
  let results;
  try {
    results = await db.batch([...base, ...after]);
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY/i.test(String(err?.message || err))) {
      const fresh = await getDraftRow(db, draft.id);
      return { ok: false, code: fresh?.status === 'pending' ? 'slug_taken' : 'not_pending' };
    }
    throw err;
  }
  // Only the call whose own batch closed the draft succeeded: a second approver's guard found it already decided.
  if (results[base.length + update].meta.changes !== 1) return { ok: false, code: 'not_pending' };
  return { ok: true, itemId: (await getDraftRow(db, draft.id)).item_id };
}

/** Where each photo of a watch lives (migration 0010 for the front, 0019 for the back, 0023 for the side view and the detail) and the history field it records. */
const PHOTO_SIDE = {
  front: { table: 'item_photos', field: 'photo' }, back: { table: 'item_photos_back', field: 'photo_back' },
  side: { table: 'item_photos_side', field: 'photo_side' }, detail: { table: 'item_photos_detail', field: 'photo_detail' },
};

/**
 * Record a piece's photo (replacing the previous one), with its event, and mark the piece changed so the next publish carries it.
 * `side` is 'front' (the cover, the default; jewelry only has this one), 'back', 'side' or 'detail' (a watch's optional pictures).
 * Guarded by the updated_at the caller read; returns false when the piece changed underneath.
 */
export async function setWatchPhoto(db, { id, seenUpdatedAt, now, key, ext, bytes, actor, oldKey, side = 'front' }) {
  const { table, field } = PHOTO_SIDE[side];
  const guard = `EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)`;
  await db.batch([
    db.prepare(
      `INSERT INTO ${table} (item_id, key, ext, bytes, uploaded_at, uploaded_by) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}
       ON CONFLICT(item_id) DO UPDATE SET key = excluded.key, ext = excluded.ext, bytes = excluded.bytes, uploaded_at = excluded.uploaded_at, uploaded_by = excluded.uploaded_by`,
    ).bind(id, key, ext, bytes, now, actor, id, seenUpdatedAt),
    db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`).bind(id, field, oldKey ?? null, key, actor, now, id, seenUpdatedAt),
    db.prepare(`INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE ${guard} ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now), id, seenUpdatedAt),
    db.prepare(`UPDATE items SET updated_at = ? WHERE id = ? AND updated_at = ?`).bind(now, id, seenUpdatedAt),
  ]);
  const row = await db.prepare(`SELECT updated_at FROM items WHERE id = ?`).bind(id).first();
  return row?.updated_at === now;
}

const ITEM_COLUMNS = ['status', 'price_usd'];
const SPEC_COLUMNS = ['brand', 'model', 'reference', 'movement', 'case_size_mm', 'has_box', 'has_papers', 'material'];

/**
 * Apply already-validated changes to one piece, atomically: the changed columns, one item_events row per
 * field, updated_at / sold_at, and meta.last_change_at. Every statement is guarded by the updated_at the
 * caller read, so a concurrent edit makes the whole batch a no-op. Returns true if it applied, false if
 * the piece changed underneath (the caller answers 409).
 * `changes` is [{ column, old, new }] with values already in D1 form (booleans as 0/1) and `eventOld`/`eventNew` as text.
 */
export async function applyChanges(db, { id, seenUpdatedAt, now, changes, actor, sold, salePlan }) {
  const guard = `EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)`;
  const stmts = [];
  for (const c of changes) {
    stmts.push(db.prepare(
      `INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
    ).bind(id, c.column, c.eventOld, c.eventNew, actor, now, id, seenUpdatedAt));
  }
  // The sale record follows the status (campaign measurement): inside this batch, before the item update, under the same guard.
  stmts.push(...saleStatements(db, { itemId: id, seenUpdatedAt, now, actor, sold, plan: salePlan }));
  const spec = changes.filter((c) => SPEC_COLUMNS.includes(c.column));
  if (spec.length) {
    stmts.push(db.prepare(
      `UPDATE watch_specs SET ${spec.map((c) => `${c.column} = ?`).join(', ')} WHERE item_id = ? AND ${guard}`,
    ).bind(...spec.map((c) => c.value), id, id, seenUpdatedAt));
  }
  const item = changes.filter((c) => ITEM_COLUMNS.includes(c.column));
  const sets = [...item.map((c) => `${c.column} = ?`), 'updated_at = ?'];
  const args = [...item.map((c) => c.value), now];
  if (sold === 'set') { sets.push('sold_at = ?'); args.push(now); }
  if (sold === 'clear') sets.push('sold_at = NULL');
  stmts.push(db.prepare(`UPDATE items SET ${sets.join(', ')} WHERE id = ? AND updated_at = ?`).bind(...args, id, seenUpdatedAt));
  // Last, and only if the item update took (its updated_at is now `now`).
  stmts.push(db.prepare(
    `INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).bind(String(now), id, now));
  const results = await db.batch(stmts);
  return results[results.length - 2].meta.changes === 1;
}

// ── Content (site copy) ──
export const listContentRows = async (db) =>
  (await db.prepare(`SELECT file, export_name, key, position, data, updated_at FROM content_records ORDER BY file, export_name, position, key`).all()).results;

export const getContentRow = (db, file, name, key) =>
  db.prepare(`SELECT file, export_name, key, position, data, updated_at, updated_by FROM content_records WHERE file = ? AND export_name = ? AND key = ?`).bind(file, name, key).first();

export const listContentEvents = async (db, file, name, key, limit = 25) =>
  (await db.prepare(`SELECT field, old_value, new_value, actor, at FROM content_events WHERE file = ? AND export_name = ? AND key = ? ORDER BY at DESC, id DESC LIMIT ?`).bind(file, name, key, limit).all()).results;

/**
 * Replace a record's data and log one event per changed field, atomically and guarded by the updated_at the
 * caller read (a concurrent edit makes the whole batch a no-op). Returns true if it applied.
 */
export async function applyContentChange(db, { file, name, key, seenUpdatedAt, now, data, changes, actor }) {
  const guard = `EXISTS (SELECT 1 FROM content_records WHERE file = ? AND export_name = ? AND key = ? AND updated_at = ?)`;
  const stmts = changes.map((c) => db.prepare(
    `INSERT INTO content_events (file, export_name, key, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard}`,
  ).bind(file, name, key, c.field, JSON.stringify(c.old), JSON.stringify(c.new), actor, now, file, name, key, seenUpdatedAt));
  stmts.push(db.prepare(
    `UPDATE content_records SET data = ?, updated_at = ?, updated_by = ? WHERE file = ? AND export_name = ? AND key = ? AND updated_at = ?`,
  ).bind(JSON.stringify(data), now, actor, file, name, key, seenUpdatedAt));
  stmts.push(db.prepare(
    `INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE EXISTS (SELECT 1 FROM content_records WHERE file = ? AND export_name = ? AND key = ? AND updated_at = ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).bind(String(now), file, name, key, now));
  const results = await db.batch(stmts);
  return results[results.length - 2].meta.changes === 1;
}

// ── Campaigns (seasonal landing pages) ──
export const listCampaignRows = async (db) =>
  (await db.prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM campaign_items i WHERE i.campaign_id = c.id) AS piece_count FROM campaigns c ORDER BY c.id DESC`,
  ).all()).results;

export const getCampaignRow = (db, id) => db.prepare(`SELECT * FROM campaigns WHERE id = ?`).bind(id).first();

export const listCampaignItemRows = async (db, id) =>
  (await db.prepare(
    `SELECT ci.item_id, ci.position, ci.price_usd, ci.was_price_usd FROM campaign_items ci WHERE ci.campaign_id = ? ORDER BY ci.position, ci.item_id`,
  ).bind(id).all()).results;

export const listCampaignEvents = async (db, id, limit = 25) =>
  (await db.prepare(`SELECT field, old_value, new_value, actor, at FROM campaign_events WHERE campaign_id = ? AND field NOT LIKE 'spend\\_%' ESCAPE '\\' AND field NOT LIKE 'sale\\_%' ESCAPE '\\' ORDER BY at DESC, id DESC LIMIT ?`).bind(id, limit).all()).results;

/** Watches by id with what a campaign needs to judge them: current price, status and the joined spec row. */
// D1 accepts at most 100 bound values in one statement, so a long id list (a whole-inventory campaign) is read in chunks.
const ID_CHUNK = 50;
const chunked = (ids) => Array.from({ length: Math.ceil(ids.length / ID_CHUNK) }, (_, i) => ids.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK));

export async function getWatchRowsByIds(db, ids) {
  if (!ids.length) return [];
  const parts = await Promise.all(chunked(ids).map(async (c) => (await db.prepare(`${ITEM_SELECT} WHERE i.id IN (${c.map(() => '?').join(',')})`).bind(...c).all()).results));
  return parts.flat();
}

// camelCase field -> D1 column. Paragraph arrays are stored as JSON text.
export const CAMPAIGN_COLUMN = {
  slug: 'slug', status: 'status', titleEs: 'title_es', titleEn: 'title_en', subtitleEs: 'subtitle_es', subtitleEn: 'subtitle_en',
  introEs: 'intro_es', introEn: 'intro_en', termsEs: 'terms_es', termsEn: 'terms_en',
  ctaLabelEs: 'cta_label_es', ctaLabelEn: 'cta_label_en', ctaMessageEs: 'cta_message_es', ctaMessageEn: 'cta_message_en',
  heroImage: 'hero_image', startsAt: 'starts_at', endsAt: 'ends_at',
  formEnabled: 'form_enabled', formHeadingEs: 'form_heading_es', formHeadingEn: 'form_heading_en', formButtonEs: 'form_button_es', formButtonEn: 'form_button_en',
  formThanksEs: 'form_thanks_es', formThanksEn: 'form_thanks_en', formAskEmail: 'form_ask_email', formAskMessage: 'form_ask_message',
};
const FLAG_FIELDS = new Set(['formEnabled', 'formAskEmail', 'formAskMessage']);
const JSON_FIELDS = new Set(['introEs', 'introEn', 'termsEs', 'termsEn']);
const dbValue = (field, v) => (JSON_FIELDS.has(field) ? JSON.stringify(v) : FLAG_FIELDS.has(field) ? (v ? 1 : 0) : v);

/**
 * Create a campaign. The id is the next free `cmp-NNN`, above any deleted one (meta.campaign_seq_floor, see deleteCampaign), so an id is
 * never reused, taken inside the insert so two creators cannot get the same one. Returns the new id, or
 * null when the slug is already taken.
 */
export async function createCampaign(db, { d, now, actor }) {
  const fields = Object.keys(d);
  const cols = fields.map((f) => CAMPAIGN_COLUMN[f]);
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO campaigns (id, ${cols.join(', ')}, created_at, updated_at, updated_by)
         SELECT 'cmp-' || printf('%03d', MAX(COALESCE(MAX(CAST(substr(id, 5) AS INTEGER)), 0), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'campaign_seq_floor'), 0)) + 1), ${fields.map(() => '?').join(', ')}, ?, ?, ?
         FROM campaigns`,
      ).bind(...fields.map((f) => dbValue(f, d[f])), now, now, actor),
      db.prepare(
        `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at)
         SELECT id, 'created', NULL, json_quote(slug), ?, ? FROM campaigns WHERE slug = ?`,
      ).bind(actor, now, d.slug),
      db.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now)),
    ]);
  } catch (err) {
    if (/UNIQUE/i.test(String(err?.message || err))) return null;
    throw err;
  }
  return (await db.prepare(`SELECT id FROM campaigns WHERE slug = ?`).bind(d.slug).first()).id;
}

/**
 * Has this campaign ever been marked "Lista" (the only state the publish job exports)? Its history says so, even if it went back to draft.
 * A campaign that never was cannot have reached the site.
 */
export const campaignWasReady = async (db, id) =>
  Boolean(await db.prepare(`SELECT 1 AS x FROM campaign_events WHERE campaign_id = ? AND field = 'status' AND (new_value = '"ready"' OR old_value = '"ready"') LIMIT 1`).bind(id).first());

export const countCampaignRegistrations = async (db, id) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM campaign_registrations WHERE campaign_id = ?`).bind(id).first()).n;

/**
 * Delete a draft campaign for good. The guard lives in the statements themselves: still a draft, unchanged since the caller read it
 * (`seenUpdatedAt`), never marked "Lista", no registrations. Its history keeps a 'deleted' line (events outlive a campaign) and the id
 * floor keeps the next `cmp-NNN` above this one. One batch; returns true when the row went.
 */
const DELETABLE_CAMPAIGN = `FROM campaigns c WHERE c.id = ? AND c.updated_at = ? AND c.status = 'draft'
  AND NOT EXISTS (SELECT 1 FROM campaign_registrations r WHERE r.campaign_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM campaign_spend sp WHERE sp.campaign_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM item_sales sa WHERE sa.campaign_id = c.id OR sa.suggested_campaign_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM campaign_events e WHERE e.campaign_id = c.id AND e.field = 'status' AND (e.new_value = '"ready"' OR e.old_value = '"ready"'))`;
export async function deleteCampaign(db, { id, seenUpdatedAt, now, actor }) {
  const args = [id, seenUpdatedAt];
  const res = await db.batch([
    db.prepare(`INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) SELECT c.id, 'deleted', json_quote(c.slug), NULL, ?, ? ${DELETABLE_CAMPAIGN}`).bind(actor, now, ...args),
    db.prepare(
      `INSERT INTO meta (key, value)
       SELECT 'campaign_seq_floor', CAST(MAX(CAST(substr(c.id, 5) AS INTEGER), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'campaign_seq_floor'), 0)) AS TEXT) ${DELETABLE_CAMPAIGN}
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).bind(...args),
    db.prepare(`DELETE FROM campaign_items WHERE campaign_id IN (SELECT c.id ${DELETABLE_CAMPAIGN})`).bind(...args),
    db.prepare(`DELETE FROM campaigns AS c WHERE c.id = ? AND c.updated_at = ? AND c.status = 'draft'
      AND NOT EXISTS (SELECT 1 FROM campaign_registrations r WHERE r.campaign_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM campaign_spend sp WHERE sp.campaign_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM item_sales sa WHERE sa.campaign_id = c.id OR sa.suggested_campaign_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM campaign_events e WHERE e.campaign_id = c.id AND e.field = 'status' AND (e.new_value = '"ready"' OR e.old_value = '"ready"'))`).bind(...args),
  ]);
  return res[3].meta.changes === 1; // nothing publishable changed (it was never "Lista"), so last_change_at stays
}

/** Apply changed campaign fields atomically, guarded by the updated_at the caller read. `changes` is [{ field, old, new }]. */
export async function applyCampaignChange(db, { id, seenUpdatedAt, now, changes, actor }) {
  const guard = `EXISTS (SELECT 1 FROM campaigns WHERE id = ? AND updated_at = ?)`;
  const stmts = changes.map((c) => db.prepare(
    `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
  ).bind(id, c.field, JSON.stringify(c.old ?? null), JSON.stringify(c.new ?? null), actor, now, id, seenUpdatedAt));
  stmts.push(db.prepare(
    `UPDATE campaigns SET ${changes.map((c) => `${CAMPAIGN_COLUMN[c.field]} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ? AND updated_at = ?`,
  ).bind(...changes.map((c) => dbValue(c.field, c.new)), now, actor, id, seenUpdatedAt));
  stmts.push(db.prepare(
    `INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE EXISTS (SELECT 1 FROM campaigns WHERE id = ? AND updated_at = ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).bind(String(now), id, now));
  const results = await db.batch(stmts);
  return results[results.length - 2].meta.changes === 1;
}

/** One history line that is not a field edit (an image uploaded, say). Values are stored as JSON text like the others. */
export const logCampaignEvent = (db, { campaignId, field, oldValue = null, newValue = null, actor, now }) =>
  db.prepare(`INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(campaignId, field, oldValue === null ? null : JSON.stringify(oldValue), newValue === null ? null : JSON.stringify(newValue), actor, now).run();

// ── Campaign registrations ──
// Written by the public site; the admin reads them, marks one handled and deletes one on request (ARCO). These actions
// do not touch `campaigns.updated_at` (a registration is not an edit of the page) nor `last_change_at` (nothing to publish).
// Their events carry the registration id and status only, never a name, number or e-mail.
export const listRegistrationRows = async (db, campaignId) =>
  (await db.prepare(`SELECT * FROM campaign_registrations WHERE campaign_id = ? ORDER BY created_at DESC, id DESC`).bind(campaignId).all()).results;

export const getRegistrationRow = (db, campaignId, id) =>
  db.prepare(`SELECT * FROM campaign_registrations WHERE id = ? AND campaign_id = ?`).bind(id, campaignId).first();

/** Move a registration to another status, with its event. Returns false when it is gone or already in that status. */
export async function setRegistrationStatus(db, { campaignId, id, status, now, actor }) {
  const [, upd] = await db.batch([
    db.prepare(
      `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at)
       SELECT campaign_id, 'registration_status', json_object('id', id, 'status', status), json_object('id', id, 'status', ?), ?, ?
       FROM campaign_registrations WHERE id = ? AND campaign_id = ? AND status != ?`,
    ).bind(status, actor, now, id, campaignId, status),
    db.prepare(
      `UPDATE campaign_registrations SET status = ?, handled_by = ?, handled_at = ? WHERE id = ? AND campaign_id = ? AND status != ?`,
    ).bind(status, status === 'new' ? null : actor, status === 'new' ? null : now, id, campaignId, status),
  ]);
  return upd.meta.changes === 1;
}

/** Delete one registration (an ARCO cancellation) and log that it happened, without what it said. */
export async function deleteRegistration(db, { campaignId, id, now, actor }) {
  const [, del] = await db.batch([
    db.prepare(
      `INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at)
       SELECT campaign_id, 'registration_deleted', json_object('id', id), NULL, ?, ? FROM campaign_registrations WHERE id = ? AND campaign_id = ?`,
    ).bind(actor, now, id, campaignId),
    db.prepare(`DELETE FROM campaign_registrations WHERE id = ? AND campaign_id = ?`).bind(id, campaignId),
  ]);
  return del.meta.changes === 1;
}

/** Every campaign's registrations, newest first, with the campaign's title (the Clientes list and its CSV). */
export const listAllRegistrationRows = async (db, limit = 5000) =>
  (await db.prepare(`SELECT r.*, c.title_es AS campaign_title, c.slug AS campaign_slug FROM campaign_registrations r LEFT JOIN campaigns c ON c.id = r.campaign_id ORDER BY r.created_at DESC, r.id DESC LIMIT ?`).bind(limit).all()).results;

/** Record that someone downloaded the list (it is personal data, so the history says who and when). */
export const logRegistrationsExport = (db, { campaignId, count, now, actor }) =>
  db.prepare(`INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) VALUES (?, 'registrations_exported', NULL, ?, ?, ?)`)
    .bind(campaignId, JSON.stringify({ count }), actor, now).run();

/** Replace a campaign's piece list (order = array order), logging one `pieces` event; guarded like the others. */
export async function replaceCampaignItems(db, { id, seenUpdatedAt, now, items, before, actor }) {
  const guard = `EXISTS (SELECT 1 FROM campaigns WHERE id = ? AND updated_at = ?)`;
  const stmts = [
    db.prepare(`INSERT INTO campaign_events (campaign_id, field, old_value, new_value, actor, at) SELECT ?, 'pieces', ?, ?, ?, ? WHERE ${guard}`)
      .bind(id, JSON.stringify(before), JSON.stringify(items), actor, now, id, seenUpdatedAt),
    db.prepare(`DELETE FROM campaign_items WHERE campaign_id = ? AND ${guard}`).bind(id, id, seenUpdatedAt),
    ...items.map((it, i) => db.prepare(
      `INSERT INTO campaign_items (campaign_id, item_id, position, price_usd, was_price_usd) SELECT ?, ?, ?, ?, ? WHERE ${guard}`,
    ).bind(id, it.itemId, i + 1, it.priceUsd, it.wasPriceUsd, id, seenUpdatedAt)),
    db.prepare(`UPDATE campaigns SET updated_at = ?, updated_by = ? WHERE id = ? AND updated_at = ?`).bind(now, actor, id, seenUpdatedAt),
    db.prepare(
      `INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE EXISTS (SELECT 1 FROM campaigns WHERE id = ? AND updated_at = ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).bind(String(now), id, now),
  ];
  const results = await db.batch(stmts);
  return results[results.length - 2].meta.changes === 1;
}

// ── "Comparte tu pieza" consultations (migration 0016). Personal data: owner and sales only. ──
export const listConsultaRows = async (db, limit = 500) =>
  (await db.prepare(`SELECT * FROM consulta_shares ORDER BY created_at DESC, id DESC LIMIT ?`).bind(limit).all()).results;

export const getConsultaRow = (db, id) => db.prepare(`SELECT * FROM consulta_shares WHERE id = ?`).bind(id).first();

export async function countNewConsultas(db) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM consulta_shares WHERE status = 'new'`).first())?.n || 0;
}

/** Move a consultation to another status. Returns false when it is gone or already in that status. */
export async function setConsultaStatus(db, { id, status, now, actor }) {
  const res = await db.prepare(
    `UPDATE consulta_shares SET status = ?, handled_by = ?, handled_at = ? WHERE id = ? AND status != ?`,
  ).bind(status, status === 'new' ? null : actor, status === 'new' ? null : now, id, status).run();
  return res.meta.changes === 1;
}

/** Delete one consultation (an ARCO cancellation). Returns false when it is already gone. */
export async function deleteConsulta(db, id) {
  const res = await db.prepare(`DELETE FROM consulta_shares WHERE id = ?`).bind(id).run();
  return res.meta.changes === 1;
}

// ── Appointments ──
// Requested on the public site; the shop confirms (by WhatsApp) and has the last word. A slot holds at most CAPACITY CONFIRMED
// appointments, and the confirmation re-checks that inside the same statement that sets the status, so two staff members confirming
// at once cannot overfill it. Events carry the appointment id, statuses and the quote amount, never a name, number or e-mail.
export const listAppointmentRows = async (db) =>
  (await db.prepare(`SELECT a.*, v.label AS invite_label FROM appointments a LEFT JOIN vip_invites v ON v.id = a.invite_id ORDER BY a.slot_start DESC, a.id DESC LIMIT 500`).all()).results;

/**
 * Write down an appointment the team agreed with the person: it goes in confirmed. The 2 places of the slot and the repeat
 * (same number, same hour) are checked inside the insert itself. Returns the new id, or null when nothing was stored.
 */
export async function createAppointment(db, { a, actor, now, capacity }) {
  const res = await db.prepare(
    `INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, email, message, lang, consent_at, consent_version, status, created_at, handled_by, handled_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?
     WHERE (SELECT COUNT(*) FROM appointments WHERE slot_start = ? AND status = 'confirmed') < ?
       AND NOT EXISTS (SELECT 1 FROM appointments WHERE whatsapp = ? AND slot_start = ? AND status IN ('requested', 'confirmed'))`,
  ).bind(a.kind, a.piece, a.slot, a.name, a.whatsapp, a.email, a.message, a.lang, now, a.consentVersion, now, actor, now, a.slot, capacity, a.whatsapp, a.slot).run();
  if (res.meta?.changes !== 1) return null;
  const id = Number(res.meta.last_row_id);
  await db.prepare(`INSERT INTO appointment_events (appointment_id, field, old_value, new_value, actor, at) VALUES (?, 'status', NULL, ?, ?, ?)`)
    .bind(id, JSON.stringify('confirmed'), actor, now).run();
  return id;
}

export const getAppointmentRow = (db, id) => db.prepare(`SELECT * FROM appointments WHERE id = ?`).bind(id).first();

/**
 * Move an appointment from `from` to `to` (the caller has checked the transition is allowed). Returns true when it changed.
 * Confirming also needs a slot that has not started and fewer than `capacity` confirmed appointments in it.
 */
export async function setAppointmentStatus(db, { id, from, to, now, actor, capacity }) {
  const guard = to === 'confirmed'
    ? ` AND slot_start > ? AND (SELECT COUNT(*) FROM appointments o WHERE o.slot_start = appointments.slot_start AND o.status = 'confirmed') < ?`
    : '';
  const guardArgs = to === 'confirmed' ? [now, capacity] : [];
  const reopened = to === 'requested';
  const [, upd] = await db.batch([
    db.prepare(
      `INSERT INTO appointment_events (appointment_id, field, old_value, new_value, actor, at)
       SELECT id, 'status', ?, ?, ?, ? FROM appointments WHERE id = ? AND status = ?${guard}`,
    ).bind(JSON.stringify(from), JSON.stringify(to), actor, now, id, from, ...guardArgs),
    db.prepare(
      `UPDATE appointments SET status = ?, handled_by = ?, handled_at = ? WHERE id = ? AND status = ?${guard}`,
    ).bind(to, reopened ? null : actor, reopened ? null : now, id, from, ...guardArgs),
  ]);
  return upd.meta.changes === 1;
}

/** How many confirmed appointments a slot holds (to tell a full slot apart from a change made by somebody else). */
export const confirmedInSlot = async (db, slotStart) =>
  Number((await db.prepare(`SELECT COUNT(*) AS n FROM appointments WHERE slot_start = ? AND status = 'confirmed'`).bind(slotStart).first())?.n ?? 0);

/** Record or replace the quote on an appointment. Returns false when it is gone. */
export async function setAppointmentQuote(db, { id, quote, now, actor }) {
  const [, upd] = await db.batch([
    db.prepare(
      `INSERT INTO appointment_events (appointment_id, field, old_value, new_value, actor, at)
       SELECT id, 'quote', NULL, ?, ?, ? FROM appointments WHERE id = ?`,
    ).bind(JSON.stringify({ usd: quote.usd, validUntil: quote.validUntil }), actor, now, id),
    db.prepare(
      `UPDATE appointments SET quote_usd = ?, quote_valid_until = ?, quote_note = ?, quoted_by = ?, quoted_at = ? WHERE id = ?`,
    ).bind(quote.usd, quote.validUntil, quote.note, actor, now, id),
  ]);
  return upd.meta.changes === 1;
}

/** Delete one appointment on request (an ARCO cancellation); the event keeps only its id. */
export async function deleteAppointment(db, { id, now, actor }) {
  const [, del] = await db.batch([
    db.prepare(
      `INSERT INTO appointment_events (appointment_id, field, old_value, new_value, actor, at)
       SELECT id, 'appointment_deleted', NULL, NULL, ?, ? FROM appointments WHERE id = ?`,
    ).bind(actor, now, id),
    db.prepare(`DELETE FROM appointments WHERE id = ?`).bind(id),
  ]);
  return del.meta.changes === 1;
}

// ── VIP menu (invites + private entries) ──
// Everything here is admin-only. Events carry ids and field names, never a client's label or an invite code.
const vipEvent = (db, entity, entityId, field, oldValue, newValue, actor, now) =>
  db.prepare(`INSERT INTO vip_events (entity, entity_id, field, old_value, new_value, actor, at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(entity, entityId, field, oldValue === null ? null : JSON.stringify(oldValue), newValue === null ? null : JSON.stringify(newValue), actor, now);

export const listInviteRows = async (db) => (await db.prepare(`SELECT * FROM vip_invites ORDER BY created_at DESC, id DESC LIMIT 500`).all()).results;

/** Store a new invite (only the hash of its code) and its event. Returns the new id. */
export async function createInvite(db, { codeHash, label, clientId = null, expiresAt, actor, now }) {
  const res = await db.prepare(`INSERT INTO vip_invites (code_hash, label, client_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(codeHash, label, clientId, actor, now, expiresAt).run();
  const id = Number(res.meta?.last_row_id);
  await vipEvent(db, 'invite', id, 'created', null, { expiresAt }, actor, now).run();
  return id;
}

/** Revoke an invite (the code stops opening the menu at once). False when it is gone or already revoked. */
export async function revokeInvite(db, { id, actor, now }) {
  const [, upd] = await db.batch([
    db.prepare(`INSERT INTO vip_events (entity, entity_id, field, old_value, new_value, actor, at) SELECT 'invite', id, 'revoked', NULL, NULL, ?, ? FROM vip_invites WHERE id = ? AND revoked_at IS NULL`).bind(actor, now, id),
    db.prepare(`UPDATE vip_invites SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL`).bind(now, actor, id),
  ]);
  return upd.meta.changes === 1;
}

export const listEntryRows = async (db) => (await db.prepare(`SELECT * FROM vip_entries ORDER BY sort, id`).all()).results;
export const getEntryRow = (db, id) => db.prepare(`SELECT * FROM vip_entries WHERE id = ?`).bind(id).first();

const ENTRY_COLUMN = {
  kind: 'kind', titleEs: 'title_es', titleEn: 'title_en', bodyEs: 'body_es', bodyEn: 'body_en', priceUsd: 'price_usd', image: 'image', active: 'active', sort: 'sort',
  itemKind: 'item_kind', brand: 'brand', model: 'model', reference: 'reference', movement: 'movement', caseSizeMm: 'case_size_mm', hasBox: 'has_box', hasPapers: 'has_papers', reservedUntil: 'reserved_until',
};

export async function createEntry(db, { d, actor, now }) {
  const res = await db.prepare(
    `INSERT INTO vip_entries (kind, title_es, title_en, body_es, body_en, price_usd, image, active, sort, item_kind, brand, model, reference, movement, case_size_mm, has_box, has_papers, reserved_until, created_at, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(d.kind, d.titleEs, d.titleEn, d.bodyEs, d.bodyEn, d.priceUsd, d.image, d.active, d.sort,
    d.itemKind ?? 'watch', d.brand ?? '', d.model ?? '', d.reference ?? '', d.movement ?? '', d.caseSizeMm ?? 0, d.hasBox ?? 0, d.hasPapers ?? 0, d.reservedUntil ?? null, now, now, actor).run();
  const id = Number(res.meta?.last_row_id);
  await vipEvent(db, 'entry', id, 'entry_saved', null, { fields: Object.keys(d) }, actor, now).run();
  return id;
}

/** The piece codes (PJ-086) of the jewelry and gems already copied into the private menu. */
export async function vipJewelRefs(db) {
  const rows = (await db.prepare(`SELECT reference FROM vip_entries WHERE item_kind IN ('jewelry', 'gem') AND reference != ''`).all()).results;
  return new Set(rows.map((r) => r.reference));
}

/**
 * Copy jewelry and gem pieces (API shape) into the private menu. A piece already there (same code) is left alone, so pressing it twice
 * never duplicates. Sold pieces are not copied. Returns { added, existing, skipped } as piece codes.
 */
export async function copyJewelsToVip(db, { jewels, actor, now }) {
  const have = await vipJewelRefs(db);
  const added = [];
  const existing = [];
  const skipped = [];
  for (const j of jewels) {
    const code = vipRef(j.id);
    if (j.status === 'Sold') { skipped.push(code); continue; }
    if (have.has(code)) { existing.push(code); continue; }
    const d = jewelToEntry(j);
    if (d.err) { skipped.push(code); continue; }
    await createEntry(db, { d, actor, now });
    have.add(code);
    added.push(code);
  }
  return { added, existing, skipped };
}

export async function updateEntry(db, { id, d, actor, now }) {
  const cols = Object.keys(d).map((k) => ENTRY_COLUMN[k]);
  const [, upd] = await db.batch([
    vipEvent(db, 'entry', id, 'entry_saved', null, { fields: Object.keys(d) }, actor, now),
    db.prepare(`UPDATE vip_entries SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`).bind(...Object.values(d), now, actor, id),
  ]);
  return upd.meta.changes === 1;
}

export async function deleteEntry(db, { id, actor, now }) {
  const [, del] = await db.batch([
    db.prepare(`INSERT INTO vip_events (entity, entity_id, field, old_value, new_value, actor, at) SELECT 'entry', id, 'entry_deleted', NULL, NULL, ?, ? FROM vip_entries WHERE id = ?`).bind(actor, now, id),
    db.prepare(`DELETE FROM vip_entries WHERE id = ?`).bind(id),
  ]);
  return del.meta.changes === 1;
}

// ── VIP clients (personal data: admin only; the events say which client and which field, never a value) ──
const clientEvent = (db, clientId, field, actor, now) =>
  db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) VALUES (?, ?, ?, ?)`).bind(clientId, field, actor, now);

export const listClientRows = async (db) => (await db.prepare(`SELECT * FROM vip_clients ORDER BY name COLLATE NOCASE, id LIMIT 1000`).all()).results;
export const getClientRow = (db, id) => db.prepare(`SELECT * FROM vip_clients WHERE id = ?`).bind(id).first();
export const listPurchaseRows = async (db) => (await db.prepare(`SELECT * FROM vip_purchases ORDER BY COALESCE(bought_on, '') DESC, id DESC LIMIT 5000`).all()).results;

const CLIENT_COLUMN = { name: 'name', whatsapp: 'whatsapp', interests: 'interests', notes: 'notes', consentNote: 'consent_note', consentOn: 'consent_on' };

const panamaToday = (now) => new Date(now - 5 * 3_600_000).toISOString().slice(0, 10);

export async function createClient(db, { d, actor, now }) {
  const e = emailColumns({}, d, panamaToday(now));
  const res = await db.prepare(
    `INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, consent_on, email, email_consent_on, email_consent_version, email_optout_at, email_token, created_by, created_at, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(d.name, d.whatsapp, d.interests, d.notes, d.consentNote, d.consentOn, e.email, e.email_consent_on, e.email_consent_version, e.email_optout_at, e.email_token, actor, now, actor, now).run();
  const id = Number(res.meta?.last_row_id);
  await clientEvent(db, id, 'created', actor, now).run();
  if (e.email_consent_on) await clientEvent(db, id, 'email_consent_recorded', actor, now).run();
  return id;
}

export async function updateClient(db, { id, d, actor, now }) {
  const { email, emailConsent, ...plain } = d;
  const sets = Object.fromEntries(Object.entries(plain).map(([k, v]) => [CLIENT_COLUMN[k], v]));
  const extra = [];
  if (email !== undefined || emailConsent !== undefined) {
    const before = await getClientRow(db, id);
    if (!before) return false;
    const e = emailColumns(before, d, panamaToday(now));
    Object.assign(sets, e);
    if (e.email_consent_on && e.email_consent_on !== before.email_consent_on) extra.push('email_consent_recorded');
    if (!e.email_consent_on && before.email_consent_on) extra.push('email_consent_withdrawn');
  }
  const cols = Object.keys(sets);
  const stmts = [
    db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) SELECT id, 'updated', ?, ? FROM vip_clients WHERE id = ?`).bind(actor, now, id),
    db.prepare(`UPDATE vip_clients SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`).bind(...Object.values(sets), now, actor, id),
    ...extra.map((f) => db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) SELECT id, ?, ?, ? FROM vip_clients WHERE id = ?`).bind(f, actor, now, id)),
  ];
  const [, upd] = await db.batch(stmts);
  return upd.meta.changes === 1;
}

/** Clients that may be e-mailed now (address + consent + no opt-out), minus those already sent this announcement `batch`. */
export const listEmailableClients = async (db, batch) =>
  (await db.prepare(
    `SELECT c.* FROM vip_clients c
     WHERE c.email != '' AND c.email_consent_on IS NOT NULL AND c.email_optout_at IS NULL AND c.email_token != ''
       AND NOT EXISTS (SELECT 1 FROM vip_email_log l WHERE l.batch = ? AND l.client_id = c.id AND l.status = 'sent')
     ORDER BY c.name COLLATE NOCASE, c.id LIMIT 1000`,
  ).bind(batch).all()).results;

export const countEmailBlocked = async (db) =>
  (await db.prepare(
    `SELECT SUM(email = '') AS no_email, SUM(email != '' AND email_consent_on IS NULL) AS no_consent, SUM(email_optout_at IS NOT NULL) AS opted_out FROM vip_clients`,
  ).first()) ?? {};

/** One line per send attempt: ids only, never an address or a text. */
export const logEmailSends = (db, rows, { kind, batch, actor, now }) =>
  rows.length
    ? db.batch(rows.map((r) => db.prepare(`INSERT INTO vip_email_log (client_id, kind, batch, status, actor, at) VALUES (?, ?, ?, ?, ?, ?)`).bind(r.clientId, kind, batch, r.status, actor, now)))
    : Promise.resolve([]);

/** Erase a client on request (/arco-rights): the client and the purchases go, their invitations are revoked and lose the name. */
export async function deleteClient(db, { id, actor, now }) {
  const [, , , del] = await db.batch([
    db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) SELECT id, 'deleted', ?, ? FROM vip_clients WHERE id = ?`).bind(actor, now, id),
    db.prepare(`UPDATE vip_invites SET revoked_at = COALESCE(revoked_at, ?), revoked_by = COALESCE(revoked_by, ?), label = 'Cliente eliminado', client_id = NULL WHERE client_id = ?`).bind(now, actor, id),
    db.prepare(`DELETE FROM vip_purchases WHERE client_id = ?`).bind(id),
    db.prepare(`DELETE FROM vip_clients WHERE id = ?`).bind(id),
  ]);
  return del.meta.changes === 1;
}

export async function addPurchase(db, { clientId, d, actor, now }) {
  const [, ins] = await db.batch([
    db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) SELECT id, 'purchase_added', ?, ? FROM vip_clients WHERE id = ?`).bind(actor, now, clientId),
    db.prepare(`INSERT INTO vip_purchases (client_id, description, bought_on, notes, created_by, created_at) SELECT id, ?, ?, ?, ?, ? FROM vip_clients WHERE id = ?`).bind(d.description, d.boughtOn, d.notes, actor, now, clientId),
  ]);
  return ins.meta.changes === 1 ? Number(ins.meta.last_row_id) : null;
}

export async function deletePurchase(db, { clientId, id, actor, now }) {
  const [, del] = await db.batch([
    db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) SELECT client_id, 'purchase_deleted', ?, ? FROM vip_purchases WHERE id = ? AND client_id = ?`).bind(actor, now, id, clientId),
    db.prepare(`DELETE FROM vip_purchases WHERE id = ? AND client_id = ?`).bind(id, clientId),
  ]);
  return del.meta.changes === 1;
}

export const logVipImage = (db, { key, bytes, actor, now }) => vipEvent(db, 'entry', 0, 'image_uploaded', null, { key, bytes }, actor, now).run();

// ── Summary (landing screen): read-only counts and short lists ──
/** Pieces created from the admin since `since` (the seed and import scripts are not "new inventory"), newest first. */
export const listRecentNewPieces = async (db, since, limit = 6) =>
  (await db.prepare(
    `SELECT i.id, w.brand, w.model, w.reference, i.status, i.price_usd, e.at AS created_at, (p.item_id IS NOT NULL) AS has_photo
       FROM item_events e JOIN items i ON i.id = e.item_id JOIN watch_specs w ON w.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id
      WHERE e.field = 'created' AND e.at >= ? AND e.actor NOT IN ('seed', 'script') AND i.kind = 'watch'
      ORDER BY e.at DESC, e.id DESC LIMIT ?`,
  ).bind(since, limit).all()).results;

export const countWatchesByStatus = async (db) =>
  (await db.prepare(`SELECT status, COUNT(*) AS n FROM items WHERE kind = 'watch' GROUP BY status`).all()).results;

/** Resumen charts: watches by brand and status, and the moments pieces (watches, jewelry and gems) were marked as sold since `since`. */
export const countWatchesByBrandStatus = async (db) =>
  (await db.prepare(`SELECT w.brand AS brand, i.status AS status, COUNT(*) AS n FROM items i JOIN watch_specs w ON w.item_id = i.id WHERE i.kind = 'watch' GROUP BY w.brand, i.status`).all()).results;

export const listSoldTimes = async (db, since) =>
  (await db.prepare(`SELECT sold_at FROM items WHERE status = 'Sold' AND sold_at IS NOT NULL AND sold_at >= ?`).bind(since).all()).results.map((r) => r.sold_at);

/** The second catalog in the Resumen: counts by status and the pieces created in the last days (jewelry and gems together). */
export const countJewelsByStatus = async (db) =>
  (await db.prepare(`SELECT i.status, COUNT(*) AS n FROM items i JOIN jewelry_specs j ON j.item_id = i.id WHERE i.kind IN ('jewelry', 'gem') GROUP BY i.status`).all()).results;

export const listRecentNewJewels = async (db, since, limit = 6) =>
  (await db.prepare(
    `SELECT i.id, j.title_es, j.reference, i.status, i.price_usd, e.at AS created_at, (p.item_id IS NOT NULL) AS has_photo
       FROM item_events e JOIN items i ON i.id = e.item_id JOIN jewelry_specs j ON j.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id
      WHERE e.field = 'created' AND e.at >= ? AND e.actor NOT IN ('seed', 'script') AND i.kind IN ('jewelry', 'gem')
      ORDER BY e.at DESC, e.id DESC LIMIT ?`,
  ).bind(since, limit).all()).results;

/** Purchases (the shop buys a piece): open 'sell' appointments, those awaiting an answer first, then the soonest slots. No names or numbers. */
export const listOpenPurchases = async (db, limit = 6) =>
  (await db.prepare(
    `SELECT id, piece, slot_start, status, quote_usd FROM appointments WHERE kind = 'sell' AND status IN ('requested', 'confirmed')
      ORDER BY (status = 'requested') DESC, slot_start LIMIT ?`,
  ).bind(limit).all()).results;

/** Appointments of any kind still waiting for the team to answer (status 'requested'). */
export const countRequestedAppointments = async (db) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM appointments WHERE status = 'requested'`).first())?.n || 0;

/** The Escritorio calendar: slot, kind and status of the appointments waiting or confirmed in a window. No names, numbers or pieces. */
export const listCalendarAppointments = async (db, from, to) =>
  (await db.prepare(
    `SELECT slot_start, kind, status FROM appointments WHERE status IN ('requested', 'confirmed') AND slot_start >= ? AND slot_start < ?
      ORDER BY slot_start LIMIT 500`,
  ).bind(from, to).all()).results;

/** The Escritorio list of next appointments: who, when and what, for the roles that may open Citas anyway (owner and sales). */
export const listUpcomingAppointments = async (db, from, to) =>
  (await db.prepare(
    `SELECT id, kind, piece, slot_start, name, status FROM appointments WHERE status IN ('requested', 'confirmed') AND slot_start >= ? AND slot_start < ?
      ORDER BY slot_start LIMIT 100`,
  ).bind(from, to).all()).results;

export const countOpenPurchases = (db, now) =>
  db.prepare(
    `SELECT SUM(status = 'requested') AS requested, SUM(status = 'confirmed' AND slot_start >= ?) AS upcoming,
            SUM(status = 'confirmed' AND quote_usd IS NULL) AS unquoted
       FROM appointments WHERE kind = 'sell' AND status IN ('requested', 'confirmed')`,
  ).bind(now).first();

// ── Próximamente (migration 0012): manual entries, plus a read of what waits in the approval queue ──
const PIPE_COLUMN = { kind: 'kind', title: 'title', notes: 'notes', link: 'link', dueOn: 'due_on', status: 'status' };

export const listPipelineRows = async (db) =>
  (await db.prepare(`SELECT * FROM pipeline_items ORDER BY COALESCE(due_on, '9999-12-31'), id`).all()).results;
export const getPipelineRow = (db, id) => db.prepare(`SELECT * FROM pipeline_items WHERE id = ?`).bind(id).first();

export async function createPipelineItem(db, { d, actor, now }) {
  const res = await db.prepare(
    `INSERT INTO pipeline_items (kind, title, notes, link, due_on, status, created_by, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(d.kind, d.title, d.notes, d.link, d.dueOn, d.status, actor, now, now, actor).run();
  return Number(res.meta?.last_row_id);
}

export async function updatePipelineItem(db, { id, d, actor, now }) {
  const cols = Object.keys(d).map((k) => PIPE_COLUMN[k]);
  const res = await db.prepare(`UPDATE pipeline_items SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`)
    .bind(...Object.values(d), now, actor, id).run();
  return res.meta.changes === 1;
}

export async function deletePipelineItem(db, id) {
  return (await db.prepare(`DELETE FROM pipeline_items WHERE id = ?`).bind(id).run()).meta.changes === 1;
}

/** Pending queue rows grouped by import file (or the hand-typed ones together): { label, source, n, since }. */
export async function listPendingBatches(db) {
  return (await db.prepare(
    `SELECT batch, batch_label, source, COUNT(*) AS n, MIN(submitted_at) AS since FROM catalog_drafts WHERE status = 'pending' GROUP BY batch, batch_label, source ORDER BY since`,
  ).all()).results;
}

// ── Jewelry and gems (migration 0013): the second catalog. Same items / item_events / item_photos, its own specs table. ──
const JEWEL_SELECT = `SELECT i.id, i.slug, i.kind, i.status, i.price_usd, i.sort_order, i.created_at, i.updated_at, i.sold_at,
       j.category, j.title_es, j.title_en, j.reference, j.material, j.weight_g, j.stones, j.has_certificate, j.has_box, i.location_id, i.shop_code,
       p.key AS photo_key, p.uploaded_at AS photo_at
  FROM items i JOIN jewelry_specs j ON j.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id`;

export const listJewelRows = async (db) => (await db.prepare(`${JEWEL_SELECT} WHERE i.kind IN ('jewelry', 'gem') ORDER BY i.sort_order, i.id`).all()).results;
export async function getJewelRowsByIds(db, ids) {
  if (!ids.length) return [];
  const parts = await Promise.all(chunked(ids).map(async (c) => (await db.prepare(`${JEWEL_SELECT} WHERE i.kind IN ('jewelry', 'gem') AND i.id IN (${c.map(() => '?').join(',')})`).bind(...c).all()).results));
  return parts.flat();
}
export const getJewelRow = (db, id) => db.prepare(`${JEWEL_SELECT} WHERE i.kind IN ('jewelry', 'gem') AND i.id = ?`).bind(id).first();

/** meta key holding the highest number ever handed out for an id prefix, so a deleted piece's id is never reused. */
export const floorKey = (prefix) => `item_seq_floor_${prefix}`;

/** The four statements of a new jewelry piece (see createJewel); an approval adds a `guard` ({ sql, args }) so the insert only happens while its draft is pending. */
export function jewelStatements(db, { d, kind, prefix, now, actor, guard = null }) {
  return [
    db.prepare(
      `INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at, sold_at)
       SELECT ? || '-' || printf('%03d', MAX(COALESCE(MAX(CAST(substr(id, 4) AS INTEGER)), 0), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = ?), 0)) + 1), ?, ?, ?, ?,
              COALESCE((SELECT MAX(sort_order) FROM items), 0) + 1, ?, ?, ?
       FROM items WHERE id GLOB ?${guard ? ` HAVING ${guard.sql}` : ''}`,
    ).bind(prefix, floorKey(prefix), kind, d.slug, d.status, d.priceUsd, now, now, d.status === 'Sold' ? now : null, `${prefix}-[0-9]*`, ...(guard ? guard.args : [])),
    db.prepare(
      `INSERT INTO jewelry_specs (item_id, category, title_es, title_en, reference, material, weight_g, stones, has_certificate, has_box)
       SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM items WHERE slug = ?`,
    ).bind(d.category, d.titleEs, d.titleEn, d.reference, d.material, d.weightG, d.stones, d.hasCertificate ? 1 : 0, d.hasBox ? 1 : 0, d.slug),
    db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'created', NULL, slug, ?, ? FROM items WHERE slug = ?`).bind(actor, now, d.slug),
    db.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now)),
  ];
}

/**
 * Create a jewelry or gem piece: the next free `pj-NNN` / `pg-NNN` and the next sort position are taken inside the insert, so two creators
 * cannot collide. One batch = one transaction (item, specs, 'created' event, meta.last_change_at). Returns the new id, or null when the slug exists.
 */
export async function createJewel(db, { d, kind, prefix, now, actor }) {
  try {
    await db.batch(jewelStatements(db, { d, kind, prefix, now, actor }));
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY/i.test(String(err?.message || err))) return null;
    throw err;
  }
  return (await db.prepare(`SELECT id FROM items WHERE slug = ?`).bind(d.slug).first())?.id ?? null;
}

const JEWEL_SPEC_COLUMNS = ['category', 'title_es', 'title_en', 'reference', 'material', 'weight_g', 'stones', 'has_certificate', 'has_box'];

/** Same contract as applyChanges (guarded by the updated_at the caller read; false when the piece changed underneath), for jewelry_specs. */
export async function applyJewelChanges(db, { id, seenUpdatedAt, now, changes, actor, sold, salePlan }) {
  const guard = `EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)`;
  const stmts = [];
  for (const c of changes) {
    stmts.push(db.prepare(
      `INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
    ).bind(id, c.column, c.eventOld, c.eventNew, actor, now, id, seenUpdatedAt));
  }
  stmts.push(...saleStatements(db, { itemId: id, seenUpdatedAt, now, actor, sold, plan: salePlan }));
  const spec = changes.filter((c) => JEWEL_SPEC_COLUMNS.includes(c.column));
  if (spec.length) {
    stmts.push(db.prepare(
      `UPDATE jewelry_specs SET ${spec.map((c) => `${c.column} = ?`).join(', ')} WHERE item_id = ? AND ${guard}`,
    ).bind(...spec.map((c) => c.value), id, id, seenUpdatedAt));
  }
  const item = changes.filter((c) => ITEM_COLUMNS.includes(c.column));
  const sets = [...item.map((c) => `${c.column} = ?`), 'updated_at = ?'];
  const args = [...item.map((c) => c.value), now];
  if (sold === 'set') { sets.push('sold_at = ?'); args.push(now); }
  if (sold === 'clear') sets.push('sold_at = NULL');
  stmts.push(db.prepare(`UPDATE items SET ${sets.join(', ')} WHERE id = ? AND updated_at = ?`).bind(...args, id, seenUpdatedAt));
  stmts.push(db.prepare(
    `INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).bind(String(now), id, now));
  const results = await db.batch(stmts);
  return results[results.length - 2].meta.changes === 1;
}

/**
 * Delete a jewelry piece that never sold (an owner's cleanup of a test or a mistake): Available, made in the panel (not seeded), in no
 * campaign, unchanged since read. The id floor (meta `item_seq_floor_<prefix>`) keeps the next id above the deleted one. One batch.
 */
export async function deleteJewel(db, { id, prefix, seenUpdatedAt, now, actor }) {
  const guard = `FROM items i WHERE i.id = ? AND i.updated_at = ? AND i.status = 'Available' ${DELETABLE_SQL}`;
  const args = [id, seenUpdatedAt];
  const res = await db.batch([
    db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT i.id, 'deleted', i.slug, NULL, ?, ? ${guard}`).bind(actor, now, ...args),
    db.prepare(
      `INSERT INTO meta (key, value)
       SELECT ?, CAST(MAX(CAST(substr(i.id, 4) AS INTEGER), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = ?), 0)) AS TEXT) ${guard}
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).bind(floorKey(prefix), floorKey(prefix), ...args),
    db.prepare(`DELETE FROM items AS i WHERE i.id = ? AND i.updated_at = ? AND i.status = 'Available' ${DELETABLE_SQL}`).bind(...args),
  ]);
  return res[2].meta.changes === 1;
}

// ── Jewelry approval queue (migration 0014): the twin of the watch queue's SQL above, on jewelry_drafts. ──
const JEWEL_DRAFT_COLUMNS = `id, status, source, batch, batch_label, slug, category, title_es, title_en, reference, material, weight_g, stones,
  has_certificate, has_box, price_usd, item_status, photo_key, photo_ext, photo_bytes, submitted_by, submitted_at, decided_by, decided_at, reject_reason, item_id`;

export const getJewelDraftRow = (db, id) => db.prepare(`SELECT ${JEWEL_DRAFT_COLUMNS} FROM jewelry_drafts WHERE id = ?`).bind(id).first();

/** Pending rows (oldest first) plus the most recent decided ones, for the queue screen. */
const KIND_SQL = { jewelry: ` AND category <> 'gem'`, gem: ` AND category = 'gem'` };
export async function listJewelDraftRows(db, { decidedLimit = 50, kind = null } = {}) {
  const only = KIND_SQL[kind] || '';
  const pending = (await db.prepare(`SELECT ${JEWEL_DRAFT_COLUMNS} FROM jewelry_drafts WHERE status = 'pending'${only} ORDER BY submitted_at, id`).all()).results;
  const decided = (await db.prepare(`SELECT ${JEWEL_DRAFT_COLUMNS} FROM jewelry_drafts WHERE status <> 'pending'${only} ORDER BY COALESCE(decided_at, submitted_at) DESC, id DESC LIMIT ?`).bind(decidedLimit).all()).results;
  return { pending, decided };
}

/** Pending drafts per queue: { jewelry, gem }. */
export async function countPendingJewelDrafts(db) {
  const r = await db.prepare(`SELECT COALESCE(SUM(category <> 'gem'), 0) AS j, COALESCE(SUM(category = 'gem'), 0) AS g FROM jewelry_drafts WHERE status = 'pending'`).first();
  return { jewelry: r?.j || 0, gem: r?.g || 0 };
}

/** Slugs (from `slugs`) that already belong to a catalog piece (any kind: slugs are unique across `items`) or wait in the jewelry queue. */
export async function takenJewelSlugs(db, slugs) {
  const out = { items: new Set(), pending: new Set() };
  for (let i = 0; i < slugs.length; i += 80) {
    const part = slugs.slice(i, i + 80);
    const marks = part.map(() => '?').join(',');
    for (const r of (await db.prepare(`SELECT slug FROM items WHERE slug IN (${marks})`).bind(...part).all()).results) out.items.add(r.slug);
    for (const r of (await db.prepare(`SELECT slug FROM jewelry_drafts WHERE status = 'pending' AND slug IN (${marks})`).bind(...part).all()).results) out.pending.add(r.slug);
  }
  return out;
}

/**
 * Queue validated pieces as pending drafts. Each insert is skipped (not failed) when the slug is a catalog piece or already pending, so a
 * race between two submitters costs a row, not the whole file. Returns the draft id per piece, in order: a number, or null when skipped.
 */
export async function insertJewelDrafts(db, { pieces, source, batch, label, actor, now }) {
  const ids = [];
  for (let i = 0; i < pieces.length; i += 100) {
    const chunk = pieces.slice(i, i + 100);
    const results = await db.batch(chunk.map((d) => db.prepare(
      `INSERT INTO jewelry_drafts (status, source, batch, batch_label, slug, category, title_es, title_en, reference, material, weight_g, stones,
                                   has_certificate, has_box, price_usd, item_status, submitted_by, submitted_at)
       SELECT 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM items WHERE slug = ?)
       ON CONFLICT DO NOTHING`,
    ).bind(source, batch, label, d.slug, d.category, d.titleEs, d.titleEn, d.reference, d.material, d.weightG, d.stones,
      d.hasCertificate ? 1 : 0, d.hasBox ? 1 : 0, d.priceUsd, d.status, actor, now, d.slug)));
    for (const r of results) ids.push(r.meta.changes === 1 ? r.meta.last_row_id : null);
  }
  return ids;
}

/** Attach (or replace) the photo of a pending draft. False when the draft is not pending any more. */
export async function setJewelDraftPhoto(db, { id, key, ext, bytes }) {
  const r = await db.prepare(`UPDATE jewelry_drafts SET photo_key = ?, photo_ext = ?, photo_bytes = ? WHERE id = ? AND status = 'pending'`).bind(key, ext, bytes, id).run();
  return r.meta.changes === 1;
}

/** Close a pending draft without creating a piece: 'rejected' (an owner, with a reason) or 'withdrawn' (its submitter or an owner). */
export async function closeJewelDraft(db, { id, status, reason = '', actor, now }) {
  const r = await db.prepare(
    `UPDATE jewelry_drafts SET status = ?, reject_reason = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`,
  ).bind(status, reason, actor, now, id).run();
  return r.meta.changes === 1;
}

/**
 * Approve one pending draft: create the piece (the same insert as "Nueva joya"), copy the draft's photo into item_photos, record who
 * submitted and who approved, and close the draft, all in one batch. The insert is guarded by "this draft is still pending", so two
 * owners approving at once create one piece. `kind` and `prefix` come from the draft's category. Returns { ok: true, itemId } or
 * { ok: false, code } ('not_pending' | 'slug_taken').
 */
export async function approveJewelDraft(db, { draft, kind, prefix, now, actor }) {
  const piece = {
    slug: draft.slug, category: draft.category, titleEs: draft.title_es, titleEn: draft.title_en || '', reference: draft.reference || '',
    material: draft.material || '', weightG: draft.weight_g, stones: draft.stones || '', hasCertificate: Boolean(draft.has_certificate),
    hasBox: Boolean(draft.has_box), priceUsd: draft.price_usd, status: draft.item_status,
  };
  const bySlug = `FROM items WHERE slug = ?`;
  const after = [];
  if (draft.photo_key) {
    after.push(db.prepare(`INSERT OR IGNORE INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) SELECT id, ?, ?, ?, ?, ? ${bySlug}`)
      .bind(draft.photo_key, draft.photo_ext, draft.photo_bytes ?? 0, now, draft.submitted_by, draft.slug));
    after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'photo', NULL, ?, ?, ? ${bySlug}`)
      .bind(draft.photo_key, draft.submitted_by, now, draft.slug));
  }
  after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'submitted_by', NULL, ?, ?, ? ${bySlug}`)
    .bind(`jewelry-draft:${draft.id}`, draft.submitted_by, draft.submitted_at, draft.slug));
  after.push(db.prepare(
    `UPDATE jewelry_drafts SET status = 'approved', decided_by = ?, decided_at = ?, item_id = (SELECT id ${bySlug})
     WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 ${bySlug})`,
  ).bind(actor, now, draft.slug, draft.id, draft.slug));
  const update = after.length - 1; // the draft UPDATE is the last of `after`
  const base = jewelStatements(db, {
    d: piece, kind, prefix, now, actor,
    guard: { sql: `EXISTS (SELECT 1 FROM jewelry_drafts WHERE id = ? AND status = 'pending')`, args: [draft.id] },
  });
  let results;
  try {
    results = await db.batch([...base, ...after]);
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY/i.test(String(err?.message || err))) {
      const fresh = await getJewelDraftRow(db, draft.id);
      return { ok: false, code: fresh?.status === 'pending' ? 'slug_taken' : 'not_pending' };
    }
    throw err;
  }
  // Only the call whose own batch closed the draft succeeded: a second approver's guard found it already decided.
  if (results[base.length + update].meta.changes !== 1) return { ok: false, code: 'not_pending' };
  return { ok: true, itemId: (await getJewelDraftRow(db, draft.id)).item_id };
}


// ── Collectibles (migration 0035): the third catalog. Same items / item_events / item_photos; a piece is items.line = 'collectible' (kind 'jewelry'). ──
const COLLECT_SELECT = `SELECT i.id, i.slug, i.kind, i.status, i.price_usd, i.sort_order, i.created_at, i.updated_at, i.sold_at,
       c.category, c.title_es, c.title_en, c.issuer_country, c.denomination, c.year_num, c.year_text, c.mint_mark, c.catalog_ref, c.material, c.fineness,
       c.weight_g, c.diameter_mm, c.grader, c.grade, c.cert_number, c.internal_code, i.location_id,
       p.key AS photo_key, p.uploaded_at AS photo_at
  FROM items i JOIN collectible_specs c ON c.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id`;
const COLLECT_WHERE = `i.line = 'collectible'`;

export const listCollectibleRows = async (db) => (await db.prepare(`${COLLECT_SELECT} WHERE ${COLLECT_WHERE} ORDER BY i.sort_order, i.id`).all()).results;
export async function getCollectibleRowsByIds(db, ids) {
  if (!ids.length) return [];
  const parts = await Promise.all(chunked(ids).map(async (c) => (await db.prepare(`${COLLECT_SELECT} WHERE ${COLLECT_WHERE} AND i.id IN (${c.map(() => '?').join(',')})`).bind(...c).all()).results));
  return parts.flat();
}
export const getCollectibleRow = (db, id) => db.prepare(`${COLLECT_SELECT} WHERE ${COLLECT_WHERE} AND i.id = ?`).bind(id).first();

/** Counts by status, for the Resumen (collectibles only). */
export const countCollectiblesByStatus = async (db) =>
  (await db.prepare(`SELECT status, COUNT(*) AS n FROM items WHERE line = 'collectible' GROUP BY status`).all()).results;

const COLLECT_SPEC_COLUMNS = ['category', 'title_es', 'title_en', 'issuer_country', 'denomination', 'year_text', 'mint_mark', 'catalog_ref', 'material', 'fineness', 'weight_g', 'diameter_mm', 'grader', 'grade', 'cert_number', 'internal_code'];

/** What a unique-constraint failure was about: 'internal_code' | 'certificate' | 'slug'. */
export const uniqueConflict = (err) => {
  const m = String(err?.message || err);
  if (!/UNIQUE|PRIMARY KEY/i.test(m)) return null;
  if (/internal_code/.test(m)) return 'internal_code';
  if (/cert_number|idx_collectible_cert/.test(m)) return 'certificate';
  return 'slug';
};

/** The statements of a new collectible (see createCollectible); an approval adds a `guard` so the insert only happens while its draft is pending. */
export function collectibleStatements(db, { d, now, actor, guard = null }) {
  const prefix = 'pc';
  return [
    db.prepare(
      `INSERT INTO items (id, kind, slug, line, status, price_usd, sort_order, created_at, updated_at, sold_at)
       SELECT ? || '-' || printf('%03d', MAX(COALESCE(MAX(CAST(substr(id, 4) AS INTEGER)), 0), COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = ?), 0)) + 1), 'jewelry', ?, 'collectible', ?, ?,
              COALESCE((SELECT MAX(sort_order) FROM items), 0) + 1, ?, ?, ?
       FROM items WHERE id GLOB ?${guard ? ` HAVING ${guard.sql}` : ''}`,
    ).bind(prefix, floorKey(prefix), d.slug, d.status, d.priceUsd, now, now, d.status === 'Sold' ? now : null, `${prefix}-[0-9]*`, ...(guard ? guard.args : [])),
    db.prepare(
      `INSERT INTO collectible_specs (item_id, category, title_es, title_en, issuer_country, denomination, year_num, year_text, mint_mark, catalog_ref, material, fineness,
                                      weight_g, diameter_mm, grader, grade, cert_number, internal_code)
       SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM items WHERE slug = ? AND line = 'collectible'`,
    ).bind(d.category, d.titleEs, d.titleEn, d.issuerCountry, d.denomination, yearNum(d.year), d.year, d.mintMark, d.catalogRef, d.material, d.fineness,
      d.weightG, d.diameterMm, d.grader, d.grade, d.certNumber, d.internalCode, d.slug),
    db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'created', NULL, slug, ?, ? FROM items WHERE slug = ?`).bind(actor, now, d.slug),
    db.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(String(now)),
  ];
}

/**
 * The first free slug for a base: the base itself, then base-2, base-3... Units of one coin and grade share a base. Looks at the catalog
 * and at pending drafts; a race that still collides is caught by the caller (createCollectible reports 'slug').
 */
export async function freeCollectibleSlug(db, base) {
  const like = `${base.replace(/[\\%_]/g, '\\$&')}-%`;
  const used = new Set([
    ...(await db.prepare(`SELECT slug FROM items WHERE slug = ? OR slug LIKE ? ESCAPE '\\'`).bind(base, like).all()).results.map((r) => r.slug),
    ...(await db.prepare(`SELECT slug FROM collectible_drafts WHERE status = 'pending' AND (slug = ? OR slug LIKE ? ESCAPE '\\')`).bind(base, like).all()).results.map((r) => r.slug),
  ]);
  if (!used.has(base)) return base;
  for (let n = 2; n < 10_000; n += 1) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now()}`;
}

/** Create a collectible: next free `pc-NNN` and sort position taken inside the insert. One batch. Returns { id } or { conflict: 'slug'|'internal_code'|'certificate' }. */
export async function createCollectible(db, { d, now, actor }) {
  try {
    await db.batch(collectibleStatements(db, { d, now, actor }));
  } catch (err) {
    const conflict = uniqueConflict(err);
    if (conflict) return { conflict };
    throw err;
  }
  return { id: (await db.prepare(`SELECT id FROM items WHERE slug = ?`).bind(d.slug).first())?.id ?? null };
}

/** Same contract as applyJewelChanges (guarded by the updated_at the caller read), for collectible_specs. Returns true, false (changed underneath) or { conflict }. */
export async function applyCollectibleChanges(db, { id, seenUpdatedAt, now, changes, actor, sold, salePlan }) {
  const guard = `EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)`;
  const stmts = [];
  for (const c of changes) {
    stmts.push(db.prepare(
      `INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
    ).bind(id, c.column, c.eventOld, c.eventNew, actor, now, id, seenUpdatedAt));
  }
  stmts.push(...saleStatements(db, { itemId: id, seenUpdatedAt, now, actor, sold, plan: salePlan }));
  const spec = changes.filter((c) => COLLECT_SPEC_COLUMNS.includes(c.column));
  const year = spec.find((c) => c.column === 'year_text');
  const sets = spec.map((c) => `${c.column} = ?`);
  const args = spec.map((c) => c.value);
  if (year) { sets.push('year_num = ?'); args.push(yearNum(year.value)); }
  if (spec.length) stmts.push(db.prepare(`UPDATE collectible_specs SET ${sets.join(', ')} WHERE item_id = ? AND ${guard}`).bind(...args, id, id, seenUpdatedAt));
  const item = changes.filter((c) => ITEM_COLUMNS.includes(c.column));
  const isets = [...item.map((c) => `${c.column} = ?`), 'updated_at = ?'];
  const iargs = [...item.map((c) => c.value), now];
  if (sold === 'set') { isets.push('sold_at = ?'); iargs.push(now); }
  if (sold === 'clear') isets.push('sold_at = NULL');
  stmts.push(db.prepare(`UPDATE items SET ${isets.join(', ')} WHERE id = ? AND updated_at = ?`).bind(...iargs, id, seenUpdatedAt));
  stmts.push(db.prepare(
    `INSERT INTO meta (key, value) SELECT 'last_change_at', ? WHERE EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).bind(String(now), id, now));
  let results;
  try {
    results = await db.batch(stmts);
  } catch (err) {
    const conflict = uniqueConflict(err);
    if (conflict) return { conflict };
    throw err;
  }
  return results[results.length - 2].meta.changes === 1;
}

/** Delete a collectible that never sold: same rules as deleteJewel (Available, made in the panel, in no campaign, unchanged since read). */
export const deleteCollectible = (db, { id, seenUpdatedAt, now, actor }) => deleteJewel(db, { id, prefix: 'pc', seenUpdatedAt, now, actor });

// ── Collectibles approval queue (migration 0035): the twin of the jewelry queue; the piece's data sits in `payload` (JSON). ──
const COLLECT_DRAFT_COLUMNS = `id, status, source, batch, batch_label, slug, category, title_es, payload, price_usd, item_status, photo_key, photo_ext, photo_bytes,
  submitted_by, submitted_at, decided_by, decided_at, reject_reason, item_id`;
const PAYLOAD_KEYS = ['titleEn', 'issuerCountry', 'denomination', 'year', 'mintMark', 'catalogRef', 'material', 'fineness', 'weightG', 'diameterMm', 'grader', 'grade', 'certNumber', 'internalCode'];
const payloadOf = (d) => JSON.stringify(Object.fromEntries(PAYLOAD_KEYS.map((k) => [k, d[k] ?? null])));
/** A draft row as a validated piece (the shape collectibleStatements takes). */
export function collectibleDraftToPiece(draft) {
  let p = {};
  try { p = JSON.parse(draft.payload || '{}'); } catch { p = {}; }
  return {
    slug: draft.slug, category: draft.category, titleEs: draft.title_es, titleEn: p.titleEn || '', issuerCountry: p.issuerCountry || '', denomination: p.denomination || '',
    year: p.year || '', mintMark: p.mintMark || '', catalogRef: p.catalogRef || '', material: p.material || '', fineness: p.fineness ?? null, weightG: p.weightG || 0,
    diameterMm: p.diameterMm || 0, grader: p.grader || 'none', grade: p.grade || '', certNumber: p.certNumber || '', internalCode: p.internalCode ?? null,
    priceUsd: draft.price_usd, status: draft.item_status,
  };
}

export const getCollectibleDraftRow = (db, id) => db.prepare(`SELECT ${COLLECT_DRAFT_COLUMNS} FROM collectible_drafts WHERE id = ?`).bind(id).first();

/** Pending rows (oldest first) plus the most recent decided ones, for the queue screen. */
export async function listCollectibleDraftRows(db, { decidedLimit = 50 } = {}) {
  const pending = (await db.prepare(`SELECT ${COLLECT_DRAFT_COLUMNS} FROM collectible_drafts WHERE status = 'pending' ORDER BY submitted_at, id`).all()).results;
  const decided = (await db.prepare(`SELECT ${COLLECT_DRAFT_COLUMNS} FROM collectible_drafts WHERE status <> 'pending' ORDER BY COALESCE(decided_at, submitted_at) DESC, id DESC LIMIT ?`).bind(decidedLimit).all()).results;
  return { pending, decided };
}
export const countPendingCollectibleDrafts = async (db) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM collectible_drafts WHERE status = 'pending'`).first())?.n || 0;

/**
 * Queue validated pieces as pending drafts. A slug that is taken is made free first (-2, -3...), so several units of one coin queue fine.
 * Returns the draft id per piece, in order.
 */
export async function insertCollectibleDrafts(db, { pieces, source, batch, label, actor, now }) {
  const ids = [];
  const reserved = new Set();
  for (const d of pieces) {
    let slug = await freeCollectibleSlug(db, d.slug);
    for (let n = 2; reserved.has(slug); n += 1) slug = `${d.slug}-${n}`;
    reserved.add(slug);
    const r = await db.prepare(
      `INSERT INTO collectible_drafts (status, source, batch, batch_label, slug, category, title_es, payload, price_usd, item_status, submitted_by, submitted_at)
       VALUES ('pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(source, batch, label, slug, d.category, d.titleEs, payloadOf(d), d.priceUsd, d.status, actor, now).run();
    ids.push(r.meta.last_row_id);
  }
  return ids;
}

/** Attach (or replace) the photo of a pending draft. False when the draft is not pending any more. */
export async function setCollectibleDraftPhoto(db, { id, key, ext, bytes }) {
  const r = await db.prepare(`UPDATE collectible_drafts SET photo_key = ?, photo_ext = ?, photo_bytes = ? WHERE id = ? AND status = 'pending'`).bind(key, ext, bytes, id).run();
  return r.meta.changes === 1;
}

/** Close a pending draft without creating a piece: 'rejected' (an owner, with a reason) or 'withdrawn' (its submitter or an owner). */
export async function closeCollectibleDraft(db, { id, status, reason = '', actor, now }) {
  const r = await db.prepare(
    `UPDATE collectible_drafts SET status = ?, reject_reason = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`,
  ).bind(status, reason, actor, now, id).run();
  return r.meta.changes === 1;
}

/** Approve one pending draft: create the piece, copy the photo into item_photos, record submitter and approver, close the draft, all in one batch. Returns { ok: true, itemId } or { ok: false, code } ('not_pending' | 'slug_taken' | 'internal_code' | 'certificate'). */
export async function approveCollectibleDraft(db, { draft, now, actor }) {
  const piece = collectibleDraftToPiece(draft);
  const bySlug = `FROM items WHERE slug = ?`;
  const after = [];
  if (draft.photo_key) {
    after.push(db.prepare(`INSERT OR IGNORE INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) SELECT id, ?, ?, ?, ?, ? ${bySlug}`)
      .bind(draft.photo_key, draft.photo_ext, draft.photo_bytes ?? 0, now, draft.submitted_by, draft.slug));
    after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'photo', NULL, ?, ?, ? ${bySlug}`)
      .bind(draft.photo_key, draft.submitted_by, now, draft.slug));
  }
  after.push(db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'submitted_by', NULL, ?, ?, ? ${bySlug}`)
    .bind(`collectible-draft:${draft.id}`, draft.submitted_by, draft.submitted_at, draft.slug));
  after.push(db.prepare(
    `UPDATE collectible_drafts SET status = 'approved', decided_by = ?, decided_at = ?, item_id = (SELECT id ${bySlug})
     WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 ${bySlug})`,
  ).bind(actor, now, draft.slug, draft.id, draft.slug));
  const update = after.length - 1;
  const base = collectibleStatements(db, {
    d: piece, now, actor,
    guard: { sql: `EXISTS (SELECT 1 FROM collectible_drafts WHERE id = ? AND status = 'pending')`, args: [draft.id] },
  });
  let results;
  try {
    results = await db.batch([...base, ...after]);
  } catch (err) {
    const conflict = uniqueConflict(err);
    if (conflict) {
      const fresh = await getCollectibleDraftRow(db, draft.id);
      return { ok: false, code: fresh?.status === 'pending' ? (conflict === 'slug' ? 'slug_taken' : conflict) : 'not_pending' };
    }
    throw err;
  }
  if (results[base.length + update].meta.changes !== 1) return { ok: false, code: 'not_pending' };
  return { ok: true, itemId: (await getCollectibleDraftRow(db, draft.id)).item_id };
}

/** Which of these internal codes and (grader, certificate) pairs already belong to a catalog piece. { codes: Set, certs: Set('NGC|123') }. */
export async function takenCollectibleKeys(db, { codes = [], certs = [] }) {
  const out = { codes: new Set(), certs: new Set() };
  for (let i = 0; i < codes.length; i += 80) {
    const part = codes.slice(i, i + 80);
    for (const r of (await db.prepare(`SELECT internal_code AS c FROM collectible_specs WHERE internal_code IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results) out.codes.add(r.c);
  }
  for (let i = 0; i < certs.length; i += 40) {
    const part = certs.slice(i, i + 40);
    const rows = (await db.prepare(`SELECT grader, cert_number AS n FROM collectible_specs WHERE (grader, cert_number) IN (VALUES ${part.map(() => '(?, ?)').join(',')})`).bind(...part.flat()).all()).results;
    for (const r of rows) out.certs.add(`${r.grader}|${r.n}`);
  }
  return out;
}

// ── Ubicaciones y código de la tienda (migration 0038): one pair of columns on `items`, so the three inventories share them. ──
export const listLocationRows = async (db) =>
  (await db.prepare(`SELECT l.id, l.name, (SELECT COUNT(*) FROM items i WHERE i.location_id = l.id) AS pieces FROM locations l ORDER BY l.id`).all()).results;
export const getLocation = (db, id) => db.prepare(`SELECT id, name FROM locations WHERE id = ?`).bind(id).first();
export const countLocations = async (db) => (await db.prepare(`SELECT COUNT(*) AS n FROM locations`).first())?.n || 0;
export const createLocation = (db, { name, actor, now }) => db.prepare(`INSERT INTO locations (name, created_at, created_by) VALUES (?, ?, ?)`).bind(name, now, actor).run();
export const renameLocation = (db, { id, name }) => db.prepare(`UPDATE locations SET name = ? WHERE id = ?`).bind(name, id).run();

/** Its pieces stay, without a location; each one gets the line in its history. One batch. */
export const deleteLocation = (db, { id, name, actor, now }) => db.batch([
  db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'location', ?, NULL, ?, ? FROM items WHERE location_id = ?`).bind(name, actor, now, id),
  db.prepare(`UPDATE items SET location_id = NULL WHERE location_id = ?`).bind(id),
  db.prepare(`DELETE FROM locations WHERE id = ?`).bind(id),
]);

export const getStorageRow = (db, id) => db.prepare(
  `SELECT i.id, i.line, i.location_id, i.shop_code, l.name AS location_name, c.internal_code
     FROM items i LEFT JOIN locations l ON l.id = i.location_id LEFT JOIN collectible_specs c ON c.item_id = i.id WHERE i.id = ?`,
).bind(id).first();

/** `changes` is [{ field, column: 'location_id' | 'shop_code', value, old, new }]. updated_at is left alone on purpose (see storage-api.js). */
export const setStorage = (db, { id, changes, actor, now }) => db.batch([
  ...changes.map((c) => db.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, c.field, c.old, c.new, actor, now)),
  db.prepare(`UPDATE items SET ${changes.map((c) => `${c.column} = ?`).join(', ')} WHERE id = ?`).bind(...changes.map((c) => c.value), id),
]);

/** The other pieces that already carry this shop code, in any inventory. */
export const sameShopCode = async (db, code, id) => (await db.prepare(
  `SELECT i.id FROM items i LEFT JOIN collectible_specs c ON c.item_id = i.id WHERE i.id <> ? AND (i.shop_code = ? OR c.internal_code = ?) ORDER BY i.id LIMIT 5`,
).bind(id, code, code).all()).results.map((r) => r.id);

// ── VIP sign-ups from the public page (personal data: admin only). The public side inserts them (src/lib/vip-signup-logic.ts). ──
export const listPendingRequestRows = async (db) =>
  (await db.prepare(`SELECT * FROM vip_requests WHERE status = 'pending' ORDER BY created_at, id LIMIT 300`).all()).results;
export const getRequestRow = (db, id) => db.prepare(`SELECT * FROM vip_requests WHERE id = ?`).bind(id).first();

// Once decided, the request keeps no personal data.
const ERASE = `name = '', whatsapp = '', email = '', interests = ''`;

/**
 * A pending request becomes a VIP client, in one transaction: a double tap cannot make two. The web consent is copied as the client's consent
 * note and date; e-mail consent only when the person ticked its own box. Returns the new client id, or null when it was no longer pending.
 */
export async function approveRequest(db, { row, actor, now }) {
  const consentDay = panamaToday(row.consent_at);
  const e = emailColumns({}, { email: row.email, emailConsent: row.email_consent_at != null }, consentDay);
  if (e.email_consent_on) e.email_consent_version = row.email_consent_version;
  const note = `Se inscribió en la página web (texto ${row.consent_version})`;
  const [ins] = await db.batch([
    db.prepare(
      `INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, consent_on, email, email_consent_on, email_consent_version, email_optout_at, email_token, created_by, created_at, updated_by, updated_at)
       SELECT name, whatsapp, interests, '', ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ? FROM vip_requests WHERE id = ? AND status = 'pending'`,
    ).bind(note, consentDay, e.email, e.email_consent_on, e.email_consent_version, e.email_token, actor, now, actor, now, row.id),
    // last_insert_rowid() is the client just made: nothing else is inserted between the two statements.
    db.prepare(`UPDATE vip_requests SET status = 'approved', client_id = last_insert_rowid(), decided_by = ?, decided_at = ?, ${ERASE} WHERE id = ? AND status = 'pending'`).bind(actor, now, row.id),
  ]);
  if (ins.meta.changes !== 1) return null;
  const id = Number(ins.meta.last_row_id);
  await clientEvent(db, id, 'created', actor, now).run();
  if (e.email_consent_on) await clientEvent(db, id, 'email_consent_recorded', actor, now).run();
  return id;
}

/**
 * The same, for a number that is already in the list: their record is used, never a second one. The shop's name and notes stay; the web
 * consent and the interests are added. E-mail consent already given is never taken away by a request that did not tick the box.
 * Returns false when the request was no longer pending.
 */
export async function approveIntoClient(db, { row, client, actor, now }) {
  const consentDay = panamaToday(row.consent_at);
  const sets = {
    consent_note: `Se inscribió en la página web (texto ${row.consent_version})`,
    consent_on: consentDay,
    interests: [...new Set([...client.interests.split(','), ...row.interests.split(',')])].filter(Boolean).join(','),
  };
  const agreed = row.email_consent_at != null && row.email !== '';
  if (agreed) {
    const e = emailColumns(client, { email: row.email, emailConsent: true }, consentDay);
    Object.assign(sets, e, { email_consent_on: consentDay, email_consent_version: row.email_consent_version, email_optout_at: null });
  } else if (row.email && !client.email) {
    Object.assign(sets, emailColumns(client, { email: row.email, emailConsent: false }, consentDay));
  }
  const cols = Object.keys(sets);
  const [upd] = await db.batch([
    db.prepare(`UPDATE vip_clients SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ? AND EXISTS (SELECT 1 FROM vip_requests WHERE id = ? AND status = 'pending')`)
      .bind(...Object.values(sets), now, actor, client.id, row.id),
    db.prepare(`UPDATE vip_requests SET status = 'approved', client_id = ?, decided_by = ?, decided_at = ?, ${ERASE} WHERE id = ? AND status = 'pending'`).bind(client.id, actor, now, row.id),
  ]);
  if (upd.meta.changes !== 1) return false;
  await clientEvent(db, client.id, 'updated', actor, now).run();
  if (agreed) await clientEvent(db, client.id, 'email_consent_recorded', actor, now).run();
  return true;
}

export async function rejectRequest(db, { id, actor, now }) {
  const res = await db.prepare(`UPDATE vip_requests SET status = 'rejected', decided_by = ?, decided_at = ?, ${ERASE} WHERE id = ? AND status = 'pending'`).bind(actor, now, id).run();
  return res.meta.changes === 1;
}

// ── Personal sign-up links (Hunters) ──
export const listSignupLinkRows = async (db) =>
  (await db.prepare(`SELECT * FROM vip_signup_links WHERE used_at IS NULL AND revoked_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 300`).all()).results;

export async function createSignupLink(db, { codeHash, name, whatsapp, expiresAt, actor, now }) {
  await db.prepare(`INSERT INTO vip_signup_links (code_hash, name, whatsapp, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(codeHash, name, whatsapp, actor, now, expiresAt).run();
}

/** Revoke an unused link and erase who it was for. False when it is gone, used or already revoked. */
export async function revokeSignupLink(db, { id, now }) {
  const res = await db.prepare(`UPDATE vip_signup_links SET revoked_at = ?, name = '', whatsapp = '' WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL`).bind(now, id).run();
  return res.meta.changes === 1;
}

/** The private catalog at a glance: what invited clients see today (visible and not past its reservation) and what is hidden from them. */
export async function countCatalog(db, now) {
  const r = await db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(active = 1 AND (reserved_until IS NULL OR reserved_until >= ?)), 0) AS visible FROM vip_entries`).bind(now).first();
  return { visible: Number(r.visible), hidden: Number(r.total) - Number(r.visible) };
}
