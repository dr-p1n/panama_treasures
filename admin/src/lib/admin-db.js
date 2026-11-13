// D1 queries for the admin. All SQL lives in this file; routes never build SQL.

/** The active admin_users row for an email, or null. */
export const getAdminUser = (db, email) =>
  db.prepare(`SELECT id, email, name, role, active FROM admin_users WHERE email = ? AND active = 1`).bind(email).first();

// ── Inventory ──
const ITEM_SELECT = `SELECT i.id, i.slug, i.kind, i.status, i.price_usd, i.sort_order, i.updated_at, i.sold_at,
       w.brand, w.model, w.reference, w.movement, w.case_size_mm, w.has_box, w.has_papers
  FROM items i JOIN watch_specs w ON w.item_id = i.id`;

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

const ITEM_COLUMNS = ['status', 'price_usd'];
const SPEC_COLUMNS = ['brand', 'model', 'reference', 'movement', 'case_size_mm', 'has_box', 'has_papers'];

/**
 * Apply already-validated changes to one piece, atomically: the changed columns, one item_events row per
 * field, updated_at / sold_at, and meta.last_change_at. Every statement is guarded by the updated_at the
 * caller read, so a concurrent edit makes the whole batch a no-op. Returns true if it applied, false if
 * the piece changed underneath (the caller answers 409).
 * `changes` is [{ column, old, new }] with values already in D1 form (booleans as 0/1) and `eventOld`/`eventNew` as text.
 */
export async function applyChanges(db, { id, seenUpdatedAt, now, changes, actor, sold }) {
  const guard = `EXISTS (SELECT 1 FROM items WHERE id = ? AND updated_at = ?)`;
  const stmts = [];
  for (const c of changes) {
    stmts.push(db.prepare(
      `INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
    ).bind(id, c.column, c.eventOld, c.eventNew, actor, now, id, seenUpdatedAt));
  }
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
