// The jewelry and gems API (the second catalog). Authentication, host, role and CSRF are decided in index.js before anything here runs;
// roles.js maps `/admin/api/jewelry` to every role (field limits are enforced here, like watches) and `/admin/api/photos/jewelry` to owner and editor.
import {
  applyJewelChanges, createJewel, deleteJewel, getJewelRow, listEvents, listJewelRows, itemInCampaign, madeInPanel, setWatchPhoto,
  approveJewelDraft, closeJewelDraft, copyJewelsToVip, getJewelRowsByIds, getJewelDraftRow, insertJewelDrafts, listJewelDraftRows, setJewelDraftPhoto, takenJewelSlugs,
} from '../lib/admin-db.js';
import { CATEGORIES, PREFIX, diff, kindOf, parseNewJewel, parsePatch, toJewel, warningsFor } from '../lib/jewelry.js';
import { MAX_DRAFT_BODY, QUEUES, canDecide, canSubmit, parseIds, parseJewelryBatch, presentJewelDraft } from '../lib/jewelry-drafts.js';
import { cleanText } from '../lib/validate.js';
import { eventValue } from '../lib/inventory.js';
import { jewelryPhotoKey, shortHash } from '../lib/uploads.js';
import { fail, json, readJson, readWatchPhoto } from './api.js';
import { saleOf, salePlanFor } from './sales-api.js';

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

/**
 * "Nueva joya": owner and editor. Only an owner puts a piece straight into the catalog (201); an editor's piece waits in the jewelry
 * approval queue (202, table jewelry_drafts) until an owner approves it.
 */
async function post(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseNewJewel(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  if (!canDecide(user.role)) {
    const [draftId] = await insertJewelDrafts(env.DB, { pieces: [p.d], source: 'manual', batch: '', label: '', actor: user.email, now: Date.now() });
    if (draftId === null) return fail(409, 'slug_taken', { fields: { reference: 'taken' } });
    return json({ pending: true, draft: presentJewelDraft(await getJewelDraftRow(env.DB, draftId)), warnings: [] }, 202);
  }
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
  const salePlan = sold === 'set' ? await salePlanFor(env, { itemId: id, catalogPriceUsd: p.d.priceUsd ?? item.priceUsd, soldAt: now }) : undefined;
  const applied = await applyJewelChanges(env.DB, { id, seenUpdatedAt: item.updatedAt, now, changes, actor: user.email, sold, salePlan });
  if (!applied) {
    const fresh = await getJewelRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toJewel(fresh) : null });
  }
  const after = toJewel(await getJewelRow(env.DB, id));
  return json({ item: after, changed: changes.map((c) => c.field), warnings: warningsFor(after), ...(sold === 'set' ? { sale: await saleOf(env, id) } : {}) });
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

// ── Approval queue for new jewelry (jewelry_drafts) ──
// A piece enters the second catalog in two steps: submitted (manual or file import), then approved by an owner. Only approval writes `items`.

/** The queue screen: what waits, and the latest decisions. Editors see the same list so they can tell a piece is already waiting. */
async function listDrafts(env, user, kind) {
  const { pending, decided } = await listJewelDraftRows(env.DB, { kind });
  return json({ pending: pending.map(presentJewelDraft), decided: decided.map(presentJewelDraft), canDecide: canDecide(user.role) });
}

/** Approve a draft with the kind and id prefix its category decides. */
const approve = (env, draft, user, now) => approveJewelDraft(env.DB, { draft, kind: kindOf(draft.category), prefix: PREFIX[kindOf(draft.category)], now, actor: user.email });

/**
 * Queue pieces. `?dry=1` only checks them (the import preview): nothing is written. Otherwise every valid row becomes a pending
 * draft, and an owner may pass `autoApprove` to approve them in the same call. Rows are independent: a bad or repeated row is reported
 * with its position in the file and never blocks the rest.
 */
async function postDrafts(request, env, user, dry) {
  const parsed = await readJson(request, MAX_DRAFT_BODY);
  if (parsed.err) return parsed.err;
  const p = parseJewelryBatch(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });

  const good = p.rows.filter((r) => r.d);
  const taken = await takenJewelSlugs(env.DB, good.map((r) => r.d.slug));
  const skipped = p.rows.filter((r) => r.error).map((r) => ({ index: r.index, ...r.error }));
  const ready = [];
  for (const r of good) {
    if (taken.items.has(r.d.slug)) skipped.push({ index: r.index, code: 'exists', fields: { reference: 'taken' } });
    else if (taken.pending.has(r.d.slug)) skipped.push({ index: r.index, code: 'pending_exists', fields: { reference: 'taken' } });
    else ready.push(r);
  }
  const byIndex = (a, b) => a.index - b.index;
  if (dry) return json({ dry: true, total: p.rows.length, ok: ready.map((r) => ({ index: r.index, slug: r.d.slug, warnings: [] })), skipped: skipped.sort(byIndex) });
  if (!ready.length) return json({ batch: '', created: [], skipped: skipped.sort(byIndex), approved: [], failed: [] }, 200);

  const now = Date.now();
  const batch = p.source === 'import' ? `imp-${now}` : '';
  const ids = await insertJewelDrafts(env.DB, { pieces: ready.map((r) => r.d), source: p.source, batch, label: p.label, actor: user.email, now });
  const created = [];
  ready.forEach((r, i) => (ids[i] === null ? skipped.push({ index: r.index, code: 'pending_exists', fields: { reference: 'taken' } }) : created.push({ index: r.index, id: ids[i] })));
  console.log(JSON.stringify({ msg: 'jewelry_drafts.submitted', by: user.email, source: p.source, n: created.length, skipped: skipped.length }));

  const approved = [];
  const failed = [];
  if (p.autoApprove) {
    for (const c of created) {
      const out = await approve(env, await getJewelDraftRow(env.DB, c.id), user, Math.max(Date.now(), now));
      if (out.ok) approved.push({ id: c.id, itemId: out.itemId }); else failed.push({ id: c.id, code: out.code });
    }
  }
  return json({ batch, created, skipped: skipped.sort(byIndex), approved, failed }, 201);
}

/** Owner: approve pending drafts. Each one is its own atomic step, so one bad row (a slug taken meanwhile) never holds up the others. */
async function approveDrafts(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const ids = parseIds(parsed.body);
  if (!ids) return fail(400, 'invalid', { fields: { ids: 'invalid' } });
  const approved = [];
  const failed = [];
  for (const id of ids) {
    const draft = await getJewelDraftRow(env.DB, id);
    if (!draft) { failed.push({ id, code: 'not_found' }); continue; }
    const out = await approve(env, draft, user, Date.now());
    if (out.ok) approved.push({ id, itemId: out.itemId }); else failed.push({ id, code: out.code });
  }
  console.log(JSON.stringify({ msg: 'jewelry_drafts.approved', by: user.email, n: approved.length, failed: failed.length }));
  // "Agregar al menú privado al aprobar": a copy of each piece just approved goes to the VIP menu. Only an owner approves, and an owner may use the VIP menu.
  let vip = null;
  if (parsed.body.addToVip === true && approved.length) {
    const rows = await getJewelRowsByIds(env.DB, approved.map((a) => a.itemId));
    vip = await copyJewelsToVip(env.DB, { jewels: rows.map(toJewel), actor: user.email, now: Date.now() });
  }
  return json({ approved, failed, ...(vip ? { vip } : {}) });
}

/** Owner: turn pending drafts down, with a reason the submitter can read. */
async function rejectDrafts(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const ids = parseIds(parsed.body);
  if (!ids) return fail(400, 'invalid', { fields: { ids: 'invalid' } });
  const reason = cleanText(parsed.body.reason, 200);
  const rejected = [];
  const failed = [];
  for (const id of ids) {
    if (await closeJewelDraft(env.DB, { id, status: 'rejected', reason, actor: user.email, now: Date.now() })) rejected.push(id); else failed.push({ id, code: 'not_pending' });
  }
  return json({ rejected, failed });
}

/** Withdraw a pending draft: its submitter, or any owner. Nothing was in the catalog, so there is nothing to undo. */
async function withdrawDraft(env, id, user) {
  const draft = await getJewelDraftRow(env.DB, id);
  if (!draft) return fail(404, 'not_found');
  if (!canDecide(user.role) && draft.submitted_by !== user.email) return fail(403, 'forbidden_role');
  if (!(await closeJewelDraft(env.DB, { id, status: 'withdrawn', actor: user.email, now: Date.now() }))) return fail(409, 'not_pending');
  return json({ ok: true });
}

/** The photo of a pending draft (JPG or PNG, 6 MB): stored where the approved piece's photo will live, and attached to the piece on approval. */
async function uploadDraftPhoto(request, env, id, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  if (!canSubmit(user.role)) return fail(403, 'forbidden_role');
  const draft = await getJewelDraftRow(env.DB, id);
  if (!draft) return fail(404, 'not_found');
  if (draft.status !== 'pending') return fail(409, 'not_pending');
  if (!canDecide(user.role) && draft.submitted_by !== user.email) return fail(403, 'forbidden_role');
  const img = await readWatchPhoto(request);
  if (img.err) return img.err;
  const { key } = jewelryPhotoKey(draft.slug, await shortHash(img.bytes), img.kind.ext);
  try {
    await env.PHOTOS.put(key, img.bytes, { httpMetadata: { contentType: img.kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  if (!(await setJewelDraftPhoto(env.DB, { id, key, ext: img.kind.ext, bytes: img.bytes.length }))) return fail(409, 'not_pending');
  return json({ draft: presentJewelDraft(await getJewelDraftRow(env.DB, id)) });
}

/** Routes of the jewelry queue. Returns a response, or null when `path` is not one of them. */
async function handleJewelryDrafts(request, env, user, path, url) {
  const method = request.method;
  const GET = method === 'GET' || method === 'HEAD';
  if (path === '/admin/api/jewelry-drafts') {
    if (GET) return listDrafts(env, user, QUEUES.includes(url.searchParams.get('kind')) ? url.searchParams.get('kind') : null);
    if (method === 'POST') return postDrafts(request, env, user, url.searchParams.get('dry') === '1');
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/jewelry-drafts/approve') return method === 'POST' ? approveDrafts(request, env, user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/jewelry-drafts/reject') return method === 'POST' ? rejectDrafts(request, env, user) : fail(405, 'method_not_allowed');
  const dr = path.match(/^\/admin\/api\/jewelry-drafts\/(\d{1,12})(\/photo)?$/);
  if (dr) {
    if (dr[2]) return method === 'PUT' ? uploadDraftPhoto(request, env, Number(dr[1]), user) : fail(405, 'method_not_allowed');
    return method === 'DELETE' ? withdrawDraft(env, Number(dr[1]), user) : fail(405, 'method_not_allowed');
  }
  return null;
}

/** Routes of the second catalog. Returns a response, or null when `path` is not one of its routes. */
export async function handleJewelry(request, env, user, path, url = new URL(request.url)) {
  const queue = await handleJewelryDrafts(request, env, user, path, url);
  if (queue) return queue;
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
