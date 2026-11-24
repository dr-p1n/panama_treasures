// The jewelry and gems API (the second catalog). Authentication, host, role and CSRF are decided in index.js before anything here runs;
// roles.js maps `/admin/api/jewelry` to every role (field limits are enforced here, like watches) and `/admin/api/photos/jewelry` to owner and editor.
import {
  applyJewelChanges, createJewel, deleteJewel, getJewelRow, listEvents, listJewelRows, itemInCampaign, madeInPanel, setWatchPhoto,
} from '../lib/admin-db.js';
import { CATEGORIES, PREFIX, diff, kindOf, parseNewJewel, parsePatch, toJewel, warningsFor } from '../lib/jewelry.js';
import { eventValue } from '../lib/inventory.js';
import { jewelryPhotoKey, shortHash } from '../lib/uploads.js';
import { fail, json, readJson, readWatchPhoto } from './api.js';

const ID_RE = /^p[jg]-\d{3,}$/;

const present = (row) => toJewel(row);

async function list(env) {
  const rows = await listJewelRows(env.DB);
  return json({ items: rows.map(present), categories: CATEGORIES });
}

async function get(env, id) {
  const row = await getJewelRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const events = (await listEvents(env.DB, id)).map((e) => ({ field: e.field, old: e.old_value, new: e.new_value, actor: e.actor, at: e.at }));
  return json({ item: present(row), events });
}

/** "Nueva joya": owner only until the jewelry approval queue exists. Saved as typed. */
async function post(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseNewJewel(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const kind = kindOf(p.d.category);
  const id = await createJewel(env.DB, { d: p.d, kind, prefix: PREFIX[kind], now: Date.now(), actor: user.email });
  if (!id) return fail(409, 'slug_taken', { fields: { reference: 'taken' } });
  const row = await getJewelRow(env.DB, id);
  return json({ item: present(row), warnings: warningsFor(toJewel(row)) }, 201);
}

async function patch(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parsePatch(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getJewelRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const item = toJewel(row);
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== item.updatedAt) return fail(409, 'conflict', { item });
  // A piece never moves between jewelry and gem: its id prefix and kind would no longer match.
  if (p.d.category && kindOf(p.d.category) !== item.kind) return fail(400, 'invalid', { fields: { category: 'kind_change' } });

  const changes = diff(item, p.d).map((c) => {
    const value = typeof c.new === 'boolean' ? (c.new ? 1 : 0) : c.new;
    return { column: c.column, field: c.field, value, eventOld: eventValue(c.old), eventNew: eventValue(c.new) };
  });
  if (!changes.length) return json({ item: present(row), changed: [], warnings: warningsFor(item) });

  const statusChange = changes.find((c) => c.column === 'status');
  const sold = statusChange ? (statusChange.value === 'Sold' ? 'set' : item.status === 'Sold' ? 'clear' : null) : null;
  const now = Math.max(Date.now(), item.updatedAt + 1);
  const applied = await applyJewelChanges(env.DB, { id, seenUpdatedAt: item.updatedAt, now, changes, actor: user.email, sold });
  if (!applied) {
    const fresh = await getJewelRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toJewel(fresh) : null });
  }
  const after = toJewel(await getJewelRow(env.DB, id));
  return json({ item: after, changed: changes.map((c) => c.field), warnings: warningsFor(after) });
}

/** "Eliminar": owner only, a piece made in the panel that is Available and in no campaign. The body repeats the id. */
async function remove(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  if (parsed.body?.confirm !== id) return fail(400, 'confirm_required');
  const row = await getJewelRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (row.status !== 'Available') return fail(409, 'delete_not_available');
  if (!(await madeInPanel(env.DB, id))) return fail(409, 'delete_original');
  if (await itemInCampaign(env.DB, id)) return fail(409, 'delete_in_campaign');
  const done = await deleteJewel(env.DB, { id, prefix: id.slice(0, 2), seenUpdatedAt: row.updated_at, now: Math.max(Date.now(), row.updated_at + 1), actor: user.email });
  if (!done) return fail(409, 'conflict');
  if (row.photo_key && env.PHOTOS) {
    try { await env.PHOTOS.delete(row.photo_key); } catch (err) { console.error(JSON.stringify({ msg: 'admin.photo_delete_failed', err: String(err?.message || err) })); }
  }
  return json({ deleted: id });
}

/** A piece's photo: the raw JPG or PNG is the request body (6 MB), stored as jewelry/<slug>/<hash>.<ext> and recorded in item_photos. */
async function photo(request, env, id, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  const row = await getJewelRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const img = await readWatchPhoto(request);
  if (img.err) return img.err;
  const { bytes, kind } = img;
  const { key } = jewelryPhotoKey(row.slug, await shortHash(bytes), kind.ext);
  try {
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  const now = Math.max(Date.now(), row.updated_at + 1);
  const ok = await setWatchPhoto(env.DB, { id, seenUpdatedAt: row.updated_at, now, key, ext: kind.ext, bytes: bytes.length, actor: user.email, oldKey: row.photo_key });
  if (!ok) {
    const fresh = await getJewelRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toJewel(fresh) : null });
  }
  return json({ item: present(await getJewelRow(env.DB, id)), bytes: bytes.length, type: kind.type });
}

/** Routes of the second catalog. Returns a response, or null when `path` is not one of its routes. */
export async function handleJewelry(request, env, user, path) {
  const method = request.method;
  const GET = method === 'GET' || method === 'HEAD';
  if (path === '/admin/api/jewelry') {
    if (GET) return list(env);
    if (method === 'POST') return post(request, env, user);
    return fail(405, 'method_not_allowed');
  }
  const ph = path.match(/^\/admin\/api\/photos\/jewelry\/([^/]+)$/);
  if (ph) {
    if (!ID_RE.test(ph[1])) return fail(404, 'not_found');
    return method === 'PUT' ? photo(request, env, ph[1], user) : fail(405, 'method_not_allowed');
  }
  const m = path.match(/^\/admin\/api\/jewelry\/([^/]+)$/);
  if (m) {
    if (!ID_RE.test(m[1])) return fail(404, 'not_found');
    if (GET) return get(env, m[1]);
    if (method === 'PATCH') return patch(request, env, m[1], user);
    if (method === 'DELETE') return remove(request, env, m[1], user);
    return fail(405, 'method_not_allowed');
  }
  return null;
}
