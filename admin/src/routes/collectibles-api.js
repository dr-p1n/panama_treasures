// The collectibles API (the third catalog). Authentication, host, role and CSRF are decided in index.js before anything here runs;
// roles.js maps `/admin/api/collectibles` to every role (field limits are enforced here, like watches) and `/admin/api/photos/collectibles` to owner and editor.
import {
  applyCollectibleChanges, createCollectible, deleteCollectible, getCollectibleRow, listEvents, listCollectibleRows, itemInCampaign, madeInPanel, setWatchPhoto,
  approveCollectibleDraft, closeCollectibleDraft, getCollectibleDraftRow, insertCollectibleDrafts, listCollectibleDraftRows, setCollectibleDraftPhoto, takenCollectibleKeys,
  freeCollectibleSlug,
} from '../lib/admin-db.js';
import { CATEGORIES, CATEGORY_LABEL, GRADERS, BASE_GRADES, GRADE_ENDINGS, FINENESSES, ID_RE, diff, parseNewCollectible, parsePatch, toCollectible, warningsFor } from '../lib/collectibles.js';
import { MAX_DRAFT_BODY, canDecide, canSubmit, parseIds, parseCollectibleBatch, presentCollectibleDraft } from '../lib/collectible-drafts.js';
import { cleanText } from '../lib/validate.js';
import { eventValue } from '../lib/inventory.js';
import { collectiblePhotoKey, shortHash } from '../lib/uploads.js';
import { fail, json, readJson, readWatchPhoto } from './api.js';
import { saleOf, salePlanFor } from './sales-api.js';

const present = (row) => toCollectible(row);
const conflictFields = (c) => (c === 'internal_code' ? { internalCode: 'taken' } : c === 'certificate' ? { certNumber: 'taken' } : { titleEs: 'taken' });
/** The fields of `d` whose internal code or certificate already belong to a catalog piece, or null. */
const takenFields = (d, taken) => {
  const f = {};
  if (d.internalCode && taken.codes.has(d.internalCode)) f.internalCode = 'taken';
  if (d.certNumber && taken.certs.has(`${d.grader}|${d.certNumber}`)) f.certNumber = 'taken';
  return Object.keys(f).length ? f : null;
};

async function list(env) {
  const rows = await listCollectibleRows(env.DB);
  return json({ items: rows.map(present), categories: CATEGORIES, categoryLabels: CATEGORY_LABEL, graders: GRADERS, grades: BASE_GRADES, gradeEndings: GRADE_ENDINGS, finenesses: FINENESSES });
}

async function get(env, id) {
  const row = await getCollectibleRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const events = (await listEvents(env.DB, id)).map((e) => ({ field: e.field, old: e.old_value, new: e.new_value, actor: e.actor, at: e.at }));
  return json({ item: present(row), events });
}

/**
 * "Nuevo coleccionable": owner and editor. Only an owner puts a piece straight into the catalog (201); an editor's piece waits in the collectibles
 * approval queue (202, table collectible_drafts) until an owner approves it.
 */
async function post(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseNewCollectible(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  if (!canDecide(user.role)) {
    const taken = await takenCollectibleKeys(env.DB, { codes: p.d.internalCode ? [p.d.internalCode] : [], certs: p.d.certNumber ? [[p.d.grader, p.d.certNumber]] : [] });
    const dup = takenFields(p.d, taken);
    if (dup) return fail(409, 'taken', { fields: dup });
    const [draftId] = await insertCollectibleDrafts(env.DB, { pieces: [p.d], source: 'manual', batch: '', label: '', actor: user.email, now: Date.now() });
    return json({ pending: true, draft: presentCollectibleDraft(await getCollectibleDraftRow(env.DB, draftId)), warnings: [] }, 202);
  }
  // Several units of one coin and grade are normal: the slug gets -2, -3. A race for the same slug is retried; a certificate or code in use is a 409.
  const base = p.d.slug;
  let made = null;
  for (let attempt = 0; attempt < 3 && !made?.id; attempt += 1) {
    p.d.slug = await freeCollectibleSlug(env.DB, base);
    made = await createCollectible(env.DB, { d: p.d, now: Date.now(), actor: user.email });
    if (made.conflict && made.conflict !== 'slug') return fail(409, 'taken', { fields: conflictFields(made.conflict) });
  }
  if (!made?.id) return fail(409, 'slug_taken', { fields: { titleEs: 'taken' } });
  const row = await getCollectibleRow(env.DB, made.id);
  return json({ item: present(row), warnings: warningsFor(toCollectible(row)) }, 201);
}

async function patch(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const row = await getCollectibleRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const item = toCollectible(row);
  const p = parsePatch(parsed.body, user.role, item);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== item.updatedAt) return fail(409, 'conflict', { item });

  const changes = diff(item, p.d).map((c) => {
    return { column: c.column, field: c.field, value: c.new, eventOld: eventValue(c.old), eventNew: eventValue(c.new) };
  });
  if (!changes.length) return json({ item: present(row), changed: [], warnings: warningsFor(item) });

  const statusChange = changes.find((c) => c.column === 'status');
  const sold = statusChange ? (statusChange.value === 'Sold' ? 'set' : item.status === 'Sold' ? 'clear' : null) : null;
  const now = Math.max(Date.now(), item.updatedAt + 1);
  const salePlan = sold === 'set' ? await salePlanFor(env, { itemId: id, catalogPriceUsd: p.d.priceUsd ?? item.priceUsd, soldAt: now }) : undefined;
  const applied = await applyCollectibleChanges(env.DB, { id, seenUpdatedAt: item.updatedAt, now, changes, actor: user.email, sold, salePlan });
  if (applied?.conflict) return fail(409, 'taken', { fields: conflictFields(applied.conflict) });
  if (!applied) {
    const fresh = await getCollectibleRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toCollectible(fresh) : null });
  }
  const after = toCollectible(await getCollectibleRow(env.DB, id));
  return json({ item: after, changed: changes.map((c) => c.field), warnings: warningsFor(after), ...(sold === 'set' ? { sale: await saleOf(env, id) } : {}) });
}

/** "Eliminar": owner only, a piece made in the panel that is Available and in no campaign. The body repeats the id. */
async function remove(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  if (parsed.body?.confirm !== id) return fail(400, 'confirm_required');
  const row = await getCollectibleRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (row.status !== 'Available') return fail(409, 'delete_not_available');
  if (!(await madeInPanel(env.DB, id))) return fail(409, 'delete_original');
  if (await itemInCampaign(env.DB, id)) return fail(409, 'delete_in_campaign');
  const done = await deleteCollectible(env.DB, { id, prefix: id.slice(0, 2), seenUpdatedAt: row.updated_at, now: Math.max(Date.now(), row.updated_at + 1), actor: user.email });
  if (!done) return fail(409, 'conflict');
  if (row.photo_key && env.PHOTOS) {
    try { await env.PHOTOS.delete(row.photo_key); } catch (err) { console.error(JSON.stringify({ msg: 'admin.photo_delete_failed', err: String(err?.message || err) })); }
  }
  return json({ deleted: id });
}

/** A piece's photo: the raw JPG or PNG is the request body (6 MB), stored as collectibles/<slug>/<hash>.<ext> and recorded in item_photos. */
async function photo(request, env, id, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  const row = await getCollectibleRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const img = await readWatchPhoto(request);
  if (img.err) return img.err;
  const { bytes, kind } = img;
  const { key } = collectiblePhotoKey(row.slug, await shortHash(bytes), kind.ext);
  try {
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  const now = Math.max(Date.now(), row.updated_at + 1);
  const ok = await setWatchPhoto(env.DB, { id, seenUpdatedAt: row.updated_at, now, key, ext: kind.ext, bytes: bytes.length, actor: user.email, oldKey: row.photo_key });
  if (!ok) {
    const fresh = await getCollectibleRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toCollectible(fresh) : null });
  }
  return json({ item: present(await getCollectibleRow(env.DB, id)), bytes: bytes.length, type: kind.type });
}

// ── Approval queue for new collectibles (collectible_drafts) ──
// A piece enters the third catalog in two steps: submitted (manual or file import), then approved by an owner. Only approval writes `items`.

/** The queue screen: what waits, and the latest decisions. Editors see the same list so they can tell a piece is already waiting. */
async function listDrafts(env, user) {
  const { pending, decided } = await listCollectibleDraftRows(env.DB);
  return json({ pending: pending.map(presentCollectibleDraft), decided: decided.map(presentCollectibleDraft), canDecide: canDecide(user.role) });
}

const approve = (env, draft, user, now) => approveCollectibleDraft(env.DB, { draft, now, actor: user.email });

/**
 * Queue pieces. `?dry=1` only checks them (the import preview): nothing is written. Otherwise every valid row becomes a pending
 * draft, and an owner may pass `autoApprove` to approve them in the same call. Rows are independent: a bad or repeated row is reported
 * with its position in the file and never blocks the rest.
 */
async function postDrafts(request, env, user, dry) {
  const parsed = await readJson(request, MAX_DRAFT_BODY);
  if (parsed.err) return parsed.err;
  const p = parseCollectibleBatch(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });

  const good = p.rows.filter((r) => r.d);
  const taken = await takenCollectibleKeys(env.DB, {
    codes: good.map((r) => r.d.internalCode).filter(Boolean),
    certs: good.filter((r) => r.d.certNumber).map((r) => [r.d.grader, r.d.certNumber]),
  });
  const skipped = p.rows.filter((r) => r.error).map((r) => ({ index: r.index, ...r.error }));
  const ready = [];
  for (const r of good) {
    const dup = takenFields(r.d, taken);
    if (dup) skipped.push({ index: r.index, code: 'exists', fields: dup });
    else ready.push(r);
  }
  const byIndex = (a, b) => a.index - b.index;
  if (dry) return json({ dry: true, total: p.rows.length, ok: ready.map((r) => ({ index: r.index, slug: r.d.slug, warnings: [] })), skipped: skipped.sort(byIndex) });
  if (!ready.length) return json({ batch: '', created: [], skipped: skipped.sort(byIndex), approved: [], failed: [] }, 200);

  const now = Date.now();
  const batch = p.source === 'import' ? `imp-${now}` : '';
  const ids = await insertCollectibleDrafts(env.DB, { pieces: ready.map((r) => r.d), source: p.source, batch, label: p.label, actor: user.email, now });
  const created = ready.map((r, i) => ({ index: r.index, id: ids[i] }));
  console.log(JSON.stringify({ msg: 'collectible_drafts.submitted', by: user.email, source: p.source, n: created.length, skipped: skipped.length }));

  const approved = [];
  const failed = [];
  if (p.autoApprove) {
    for (const c of created) {
      const out = await approve(env, await getCollectibleDraftRow(env.DB, c.id), user, Math.max(Date.now(), now));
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
    const draft = await getCollectibleDraftRow(env.DB, id);
    if (!draft) { failed.push({ id, code: 'not_found' }); continue; }
    const out = await approve(env, draft, user, Date.now());
    if (out.ok) approved.push({ id, itemId: out.itemId }); else failed.push({ id, code: out.code });
  }
  console.log(JSON.stringify({ msg: 'collectible_drafts.approved', by: user.email, n: approved.length, failed: failed.length }));
  return json({ approved, failed });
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
    if (await closeCollectibleDraft(env.DB, { id, status: 'rejected', reason, actor: user.email, now: Date.now() })) rejected.push(id); else failed.push({ id, code: 'not_pending' });
  }
  return json({ rejected, failed });
}

/** Withdraw a pending draft: its submitter, or any owner. Nothing was in the catalog, so there is nothing to undo. */
async function withdrawDraft(env, id, user) {
  const draft = await getCollectibleDraftRow(env.DB, id);
  if (!draft) return fail(404, 'not_found');
  if (!canDecide(user.role) && draft.submitted_by !== user.email) return fail(403, 'forbidden_role');
  if (!(await closeCollectibleDraft(env.DB, { id, status: 'withdrawn', actor: user.email, now: Date.now() }))) return fail(409, 'not_pending');
  return json({ ok: true });
}

/** The photo of a pending draft (JPG or PNG, 6 MB): stored where the approved piece's photo will live, and attached to the piece on approval. */
async function uploadDraftPhoto(request, env, id, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  if (!canSubmit(user.role)) return fail(403, 'forbidden_role');
  const draft = await getCollectibleDraftRow(env.DB, id);
  if (!draft) return fail(404, 'not_found');
  if (draft.status !== 'pending') return fail(409, 'not_pending');
  if (!canDecide(user.role) && draft.submitted_by !== user.email) return fail(403, 'forbidden_role');
  const img = await readWatchPhoto(request);
  if (img.err) return img.err;
  const { key } = collectiblePhotoKey(draft.slug, await shortHash(img.bytes), img.kind.ext);
  try {
    await env.PHOTOS.put(key, img.bytes, { httpMetadata: { contentType: img.kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  if (!(await setCollectibleDraftPhoto(env.DB, { id, key, ext: img.kind.ext, bytes: img.bytes.length }))) return fail(409, 'not_pending');
  return json({ draft: presentCollectibleDraft(await getCollectibleDraftRow(env.DB, id)) });
}

/** Routes of the collectibles queue. Returns a response, or null when `path` is not one of them. */
async function handleCollectibleDrafts(request, env, user, path, url) {
  const method = request.method;
  const GET = method === 'GET' || method === 'HEAD';
  if (path === '/admin/api/collectible-drafts') {
    if (GET) return listDrafts(env, user);
    if (method === 'POST') return postDrafts(request, env, user, url.searchParams.get('dry') === '1');
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/collectible-drafts/approve') return method === 'POST' ? approveDrafts(request, env, user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/collectible-drafts/reject') return method === 'POST' ? rejectDrafts(request, env, user) : fail(405, 'method_not_allowed');
  const dr = path.match(/^\/admin\/api\/collectible-drafts\/(\d{1,12})(\/photo)?$/);
  if (dr) {
    if (dr[2]) return method === 'PUT' ? uploadDraftPhoto(request, env, Number(dr[1]), user) : fail(405, 'method_not_allowed');
    return method === 'DELETE' ? withdrawDraft(env, Number(dr[1]), user) : fail(405, 'method_not_allowed');
  }
  return null;
}

/** Routes of the third catalog. Returns a response, or null when `path` is not one of its routes. */
export async function handleCollectibles(request, env, user, path, url = new URL(request.url)) {
  const queue = await handleCollectibleDrafts(request, env, user, path, url);
  if (queue) return queue;
  const method = request.method;
  const GET = method === 'GET' || method === 'HEAD';
  if (path === '/admin/api/collectibles') {
    if (GET) return list(env);
    if (method === 'POST') return post(request, env, user);
    return fail(405, 'method_not_allowed');
  }
  const ph = path.match(/^\/admin\/api\/photos\/collectibles\/([^/]+)$/);
  if (ph) {
    if (!ID_RE.test(ph[1])) return fail(404, 'not_found');
    return method === 'PUT' ? photo(request, env, ph[1], user) : fail(405, 'method_not_allowed');
  }
  const m = path.match(/^\/admin\/api\/collectibles\/([^/]+)$/);
  if (m) {
    if (!ID_RE.test(m[1])) return fail(404, 'not_found');
    if (GET) return get(env, m[1]);
    if (method === 'PATCH') return patch(request, env, m[1], user);
    if (method === 'DELETE') return remove(request, env, m[1], user);
    return fail(405, 'method_not_allowed');
  }
  return null;
}
