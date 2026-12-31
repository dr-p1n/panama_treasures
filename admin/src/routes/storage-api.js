// Ubicaciones and the shop code, the same for the three inventories. roles.js: everyone reads the list and moves a piece;
// editing the list is owner and editor. Neither change touches items.updated_at or the publish state: the public site never shows them.
import {
  countLocations, createLocation, deleteLocation, getLocation, getStorageRow, listLocationRows, renameLocation, sameShopCode, setStorage,
} from '../lib/admin-db.js';
import { MAX_LOCATIONS, parseLocation, parseStorage, sameName } from '../lib/storage.js';
import { fail, json, readJson } from './api.js';

const ITEM_ID_RE = /^p[tjgc]-\d{3,}$/;

const present = (rows) => rows.map((r) => ({ id: r.id, name: r.name, pieces: r.pieces }));
const list = async (env, status = 200) => json({ locations: present(await listLocationRows(env.DB)) }, status);

/** A new name or a rename: refused when another place already has it. */
async function nameFrom(request, env, ownId = null) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed;
  const p = parseLocation(parsed.body);
  if (p.err) return { err: fail(400, 'invalid', { fields: p.err.fields }) };
  const taken = (await listLocationRows(env.DB)).some((r) => r.id !== ownId && sameName(r.name, p.name));
  return taken ? { err: fail(409, 'location_taken', { fields: { name: 'taken' } }) } : p;
}

async function add(request, env, user) {
  const p = await nameFrom(request, env);
  if (p.err) return p.err;
  if (await countLocations(env.DB) >= MAX_LOCATIONS) return fail(409, 'too_many_locations');
  await createLocation(env.DB, { name: p.name, actor: user.email, now: Date.now() });
  return list(env, 201);
}

async function rename(request, env, id) {
  if (!await getLocation(env.DB, id)) return fail(404, 'location_not_found');
  const p = await nameFrom(request, env, id);
  if (p.err) return p.err;
  await renameLocation(env.DB, { id, name: p.name });
  return list(env);
}

async function remove(env, id, user) {
  const row = await getLocation(env.DB, id);
  if (!row) return fail(404, 'location_not_found');
  await deleteLocation(env.DB, { id, name: row.name, actor: user.email, now: Date.now() });
  return list(env);
}

/** Move a piece or write its shop code. A code another piece already has is saved and reported (`sharedWith`), never refused. */
async function patchStorage(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseStorage(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getStorageRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  // A collectible's code is its "código interno", edited in its own form (collectible_specs, unique there).
  if ('shopCode' in p.d && row.line === 'collectible') return fail(400, 'invalid', { fields: { shopCode: 'unknown' } });
  let to = null;
  if (p.d.locationId != null) {
    to = await getLocation(env.DB, p.d.locationId);
    if (!to) return fail(404, 'location_not_found');
  }
  const changes = [];
  if ('locationId' in p.d && p.d.locationId !== (row.location_id ?? null)) changes.push({ field: 'location', column: 'location_id', value: p.d.locationId, old: row.location_name ?? null, new: to?.name ?? null });
  if ('shopCode' in p.d && p.d.shopCode !== (row.shop_code || '')) changes.push({ field: 'shop_code', column: 'shop_code', value: p.d.shopCode || null, old: row.shop_code || null, new: p.d.shopCode || null });
  if (changes.length) await setStorage(env.DB, { id, changes, actor: user.email, now: Date.now() });
  const fresh = await getStorageRow(env.DB, id);
  return json({
    id, locationId: fresh.location_id ?? null, shopCode: fresh.line === 'collectible' ? fresh.internal_code || '' : fresh.shop_code || '',
    sharedWith: p.d.shopCode ? await sameShopCode(env.DB, p.d.shopCode, id) : [],
  });
}

/** Returns a Response or fail(...), or null when the path is not one of these. */
export async function handleStorage(request, env, user, path) {
  const method = request.method;
  if (path === '/admin/api/locations') {
    if (method === 'GET' || method === 'HEAD') return list(env);
    if (method === 'POST') return add(request, env, user);
    return fail(405, 'method_not_allowed');
  }
  const loc = path.match(/^\/admin\/api\/locations\/(\d{1,9})$/);
  if (loc) {
    if (method === 'PATCH') return rename(request, env, Number(loc[1]));
    if (method === 'DELETE') return remove(env, Number(loc[1]), user);
    return fail(405, 'method_not_allowed');
  }
  const item = path.match(/^\/admin\/api\/storage\/([^/]+)$/);
  if (item) {
    if (!ITEM_ID_RE.test(item[1])) return fail(404, 'not_found');
    return method === 'PATCH' ? patchStorage(request, env, item[1], user) : fail(405, 'method_not_allowed');
  }
  return null;
}
