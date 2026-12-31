// The admin JSON API. Authentication, host, role and CSRF are decided in index.js before anything here runs.
import {
  applyCampaignChange, applyChanges, applyContentChange, createCampaign, createWatch, setWatchPhoto, getCampaignRow, getContentRow, getMeta, getWatchRow, getWatchRowsByIds, getJewelRowsByIds,
  confirmedInSlot, createAppointment, addPurchase, createClient, approveIntoClient, deleteClient, deletePurchase, getClientRow, listClientRows, listPurchaseRows, updateClient, createEntry, createInvite, deleteAppointment, deleteEntry, getEntryRow, listEntryRows, listInviteRows, countCatalog, createSignupLink, listSignupLinkRows, revokeSignupLink, logVipImage, revokeInvite, updateEntry, deleteRegistration, getAppointmentRow, getRegistrationRow, listAppointmentRows, setAppointmentQuote, setAppointmentStatus, listCampaignEvents, listCampaignItemRows, listCampaignRows, listContentEvents, listContentRows, listEvents,
  approveDraft, closeDraft, countPendingJewelDrafts, countPendingCollectibleDrafts, deleteWatch, itemInCampaign, madeInPanel, createPipelineItem, deletePipelineItem, getPipelineRow, listPendingBatches, listPipelineRows, updatePipelineItem, countPendingDrafts, getDraftRow, insertDrafts, listDraftRows, setDraftPhoto, takenSlugs,
  listRecentNewPieces, countEmailBlocked, listEmailableClients, logEmailSends, countWatchesByStatus, countWatchesByBrandStatus, listSoldTimes, countJewelsByStatus, listRecentNewJewels, listOpenPurchases, countOpenPurchases, countRequestedAppointments, listCalendarAppointments, listUpcomingAppointments, countNewConsultas, deleteConsulta, getConsultaRow, listConsultaRows, setConsultaStatus, listRegistrationRows, listAllRegistrationRows, listWatchRows, logCampaignEvent, logRegistrationsExport, replaceCampaignItems, setRegistrationStatus, campaignWasReady, countCampaignRegistrations, deleteCampaign,
} from '../lib/admin-db.js';
import { approveRequest, getRequestRow, listPendingRequestRows, rejectRequest } from '../lib/admin-db.js';
import { hashJoinCode, phoneDigits } from '../../../src/lib/vip-signup-logic.ts';
import { copyJewelsToVip, listJewelRows, vipJewelRefs } from '../lib/admin-db.js';
import { listSettingRows, saveSettings } from '../lib/loyalty-db.js';
import { deleteBrandName, disabledBrandKeys, listBrandNames, listBrandUses, setBrandName } from '../lib/admin-db.js';
import { brandKey, brandList, COUNTRIES, parseBrandName, presentBrand } from '../lib/brands.js';
import { toJewel } from '../lib/jewelry.js';
import { MAX_IMAGE_BYTES, WATCH_PHOTO_EXT, WATCH_PHOTO_SIDES, campaignImageKey, readBounded, shortHash, sniffImage, vipImageKey, watchPhotoKey } from '../lib/uploads.js';
import { GROUP_KEY, parseGroupLink, joinLink, presentSignupLink, presentRequest, formatCode, hashCode, inviteLink, newCode, parseClient, parseEntry, parseInvite, parsePurchase, presentClient, presentEntry, presentInvite } from '../lib/vip.js';
import { EMAIL_CONSENT_TEXT, MAX_PER_SEND, announcementMail, inviteMail, isEmailable, maskEmail, parseAnnouncement, sendMail } from '../lib/vip-email.js';
import { CAPACITY, TRANSITIONS, countByStatus as countApptStatus, parseAppointmentPatch, parseNewAppointment, presentAppointment } from '../lib/appointments.js';
import { countByStatus, parseRegistrationPatch, presentRegistration, registrationsCsv } from '../lib/registrations.js';
import { appointmentsCsv, clientsCsv } from '../lib/lists.js';
import { consultasCsv, countConsultas, parseConsultaPatch, presentConsulta } from '../lib/consultas.js';
import { ID_RE as CAMPAIGN_ID_RE, campaignWarnings, parseCampaign, parseCampaignItems, phaseOf } from '../lib/campaigns.js';
import { COLLECTIONS, KEY_RE, changedFields, findCollection, parseContentPatch, recordLabel, warningsOf } from '../lib/content.js';
import { DEFAULT_EXCLUDED_BRANDS, diff, eventValue, onSite, parseNewItem, parsePatch, toItem, warningsFor } from '../lib/inventory.js';
import { MAX_DRAFT_BODY, canDecide, canSubmit, parseDraftBatch, parseIds, presentDraft } from '../lib/drafts.js';
import { cleanText } from '../lib/validate.js';
import { dayOf, parsePipeline, presentCampaignRow, presentPipeline } from '../lib/pipeline.js';
import { dailyCounts } from '../lib/charts.js';
import { dispatchPublish, publishPreview, publishState } from '../lib/publish.js';
import { ROLE_LABEL, can, tabsFor } from '../lib/roles.js';
import { handleJewelry } from './jewelry-api.js';
import { handleCollectibles } from './collectibles-api.js';
import { handleSales, saleOf, salePlanFor } from './sales-api.js';
import { countCampaignSpend, salesAllTime, salesReportRows } from '../lib/sales-db.js';
import { buildSalesReport, deskSales } from '../lib/sales-reports.js';
import { weekList, weekStartMs } from '../lib/loyalty-reports.js';
import { handleLoyalty } from './loyalty-api.js';
import { handleGame } from './game-api.js';
import { handleStorage } from './storage-api.js';
import { handlePeople } from './people-api.js';

const MAX_BODY = 16 * 1024;
const ITEM_ID_RE = /^[a-z0-9-]{3,24}$/;

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

export const fail = (status, error, extra = {}) => ({ __fail: true, status, error, ...extra });

/** Read a small JSON body. Returns { body } or { err }. */
export async function readJson(request, max = MAX_BODY) {
  if (!String(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return { err: fail(415, 'bad_json') };
  const text = await request.text();
  if (text.length > max) return { err: fail(413, 'body_too_large') };
  try { return { body: JSON.parse(text) }; } catch { return { err: fail(400, 'bad_json') }; }
}

function parseMeta(m) {
  let published = null;
  try { published = m.published_state ? JSON.parse(m.published_state) : null; } catch { published = null; }
  return { published, lastPublishedAt: m.last_published_at ? Number(m.last_published_at) : null };
}

/** Publish snapshot, last publish time and the switched-off brands: what a piece needs to know whether it is on the site. */
async function loadCtx(env) {
  const [m, excluded] = await Promise.all([getMeta(env.DB, ['published_state', 'last_published_at']), disabledBrandKeys(env.DB, DEFAULT_EXCLUDED_BRANDS)]);
  return { ...parseMeta(m), excluded };
}

const present = (row, ctx) => {
  const item = toItem(row);
  return { ...item, onSite: onSite(item, ctx.published, ctx.lastPublishedAt, ctx.excluded) };
};

// ── Nombres de marcas: how the public site spells each brand (owner and editor). It never decides which brands are sold. ──
async function listBrands(env) {
  const [rows, uses] = await Promise.all([listBrandNames(env.DB), listBrandUses(env.DB)]);
  return json({ brands: brandList(rows, uses), countries: COUNTRIES.map(([code, name]) => ({ code, name })) });
}

/** Add a brand, change how it is written, or switch it on or off: { name: 'jaeger lecoultre', display: 'Jaeger-LeCoultre', enabled?: false, country?: 'CH' | '' }. The next Publicar carries it. */
async function putBrand(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseBrandName(parsed.body);
  if (p.err) return fail(400, 'invalid', { fields: p.err.fields });
  const row = await setBrandName(env.DB, { key: p.key, display: p.display, enabled: p.enabled, country: p.country, now: Date.now(), actor: user.email });
  console.log(JSON.stringify({ msg: 'admin.brand_set', by: user.email, key: p.key, display: p.display, enabled: Boolean(row.enabled), country: row.country ?? null }));
  return json({ brand: presentBrand(row) });
}

/** Remove a brand's entry: it falls back to its name in title case. `?key=TAG%20HEUER`. */
async function removeBrand(url, env, user) {
  const key = brandKey(url.searchParams.get('key'));
  if (!key) return fail(400, 'invalid', { fields: { key: 'required' } });
  if (!(await deleteBrandName(env.DB, { key, now: Date.now() }))) return fail(404, 'not_found');
  console.log(JSON.stringify({ msg: 'admin.brand_removed', by: user.email, key }));
  return json({ deleted: key });
}

async function listInventory(request, env) {
  const [rows, ctx, pub] = await Promise.all([listWatchRows(env.DB), loadCtx(env), publishState(env.DB, env)]);
  return json({ items: rows.map((r) => present(r, ctx)), publish: pub });
}

async function getInventory(request, env, id) {
  const row = await getWatchRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const ctx = await loadCtx(env);
  const events = (await listEvents(env.DB, id)).map((e) => ({ field: e.field, old: e.old_value, new: e.new_value, actor: e.actor, at: e.at }));
  return json({ item: present(row, ctx), events });
}

/** "Nueva pieza": owner and editor. The piece is saved as typed; it reaches the site on the next Publicar, and only once it has a photo. */
async function postInventory(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseNewItem(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  // Only an owner puts a piece straight into the catalog. Anyone else's piece waits in the approval queue (catalog_drafts).
  if (!canDecide(user.role)) {
    const [draftId] = await insertDrafts(env.DB, { pieces: [p.d], source: 'manual', batch: '', label: '', actor: user.email, now: Date.now() });
    if (draftId === null) return fail(409, 'slug_taken', { fields: { reference: 'taken' } });
    const draft = presentDraft(await getDraftRow(env.DB, draftId), await disabledBrandKeys(env.DB, DEFAULT_EXCLUDED_BRANDS));
    return json({ pending: true, draft, warnings: draft.warnings }, 202);
  }
  const id = await createWatch(env.DB, { d: p.d, now: Date.now(), actor: user.email });
  if (!id) return fail(409, 'slug_taken', { fields: { reference: 'taken' } });
  const row = await getWatchRow(env.DB, id);
  const ctx = await loadCtx(env);
  const item = present(row, ctx);
  return json({ item, warnings: [...warningsFor(toItem(row), ctx.excluded), ...(item.photo ? [] : ['off_site:no_photo'])] }, 201);
}

/** The raw image body of a watch photo, checked by its first bytes: { bytes, kind } or { err }. */
export async function readWatchPhoto(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_IMAGE_BYTES) return { err: fail(413, 'image_too_large') };
  const bytes = await readBounded(request);
  if (bytes === null) return { err: fail(413, 'image_too_large') };
  if (!bytes.length) return { err: fail(400, 'empty_image') };
  const kind = sniffImage(bytes);
  if (!kind) return { err: fail(415, 'unsupported_image') };
  if (!WATCH_PHOTO_EXT.includes(kind.ext)) return { err: fail(415, 'unsupported_watch_photo') };
  return { bytes, kind };
}

/** Which photo of the watch an upload is for: `?side=back|side|detail`, else the front. { side } or { err } for any other value. */
export function photoSide(url) {
  const side = url.searchParams.get('side') ?? 'front';
  return WATCH_PHOTO_SIDES.includes(side) ? { side } : { err: fail(400, 'invalid_side') };
}

/**
 * A piece's catalog photo: the raw file is the request body (JPG or PNG, 6 MB), stored as watches/<slug>/<hash>.<ext> in the media
 * bucket and recorded in item_photos. `?side=back|side|detail` are the optional ones: watches/<slug>/<side>-<hash>.<ext>, item_photos_back / _side / _detail.
 * Owner and editor (the `photos` area). The next Publicar copies it into the site.
 */
async function uploadWatchPhoto(request, env, id, user, side = 'front') {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  const row = await getWatchRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const img = await readWatchPhoto(request);
  if (img.err) return img.err;
  const { bytes, kind } = img;
  const { key } = watchPhotoKey(row.slug, await shortHash(bytes), kind.ext, side);
  try {
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  const now = Math.max(Date.now(), row.updated_at + 1);
  const ok = await setWatchPhoto(env.DB, { id, seenUpdatedAt: row.updated_at, now, key, ext: kind.ext, bytes: bytes.length, actor: user.email, oldKey: { front: row.photo_key, back: row.photo_back_key, side: row.photo_side_key, detail: row.photo_detail_key }[side], side });
  if (!ok) {
    const fresh = await getWatchRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toItem(fresh) : null });
  }
  const after = await getWatchRow(env.DB, id);
  const ctx = await loadCtx(env);
  return json({ item: present(after, ctx), bytes: bytes.length, type: kind.type });
}

// ── Approval queue for new pieces (catalog_drafts) ──
// A piece enters the catalog in two steps: submitted (manual or file import), then approved by an owner. Only approval writes `items`.

/** The queue screen: what waits, and the latest decisions. Editors see the same list so they can tell a piece is already waiting. */
async function listDrafts(request, env, user) {
  const [{ pending, decided }, excluded] = await Promise.all([listDraftRows(env.DB), disabledBrandKeys(env.DB, DEFAULT_EXCLUDED_BRANDS)]);
  return json({ pending: pending.map((r) => presentDraft(r, excluded)), decided: decided.map((r) => presentDraft(r, excluded)), canDecide: canDecide(user.role) });
}

/**
 * Queue pieces. `?dry=1` only checks them (the import preview): nothing is written. Otherwise every valid row becomes a pending
 * draft, and an owner may pass `autoApprove` to approve them in the same call. Rows are independent: a bad or repeated row is reported
 * with its position in the file and never blocks the rest.
 */
async function postDrafts(request, env, user, dry) {
  const parsed = await readJson(request, MAX_DRAFT_BODY);
  if (parsed.err) return parsed.err;
  const p = parseDraftBatch(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });

  const good = p.rows.filter((r) => r.d);
  const taken = await takenSlugs(env.DB, good.map((r) => r.d.slug));
  const skipped = p.rows.filter((r) => r.error).map((r) => ({ index: r.index, ...r.error }));
  const ready = [];
  for (const r of good) {
    if (taken.items.has(r.d.slug)) skipped.push({ index: r.index, code: 'exists', fields: { reference: 'taken' } });
    else if (taken.pending.has(r.d.slug)) skipped.push({ index: r.index, code: 'pending_exists', fields: { reference: 'taken' } });
    else ready.push(r);
  }
  const excluded = await disabledBrandKeys(env.DB, DEFAULT_EXCLUDED_BRANDS);
  const warn = (d) => presentDraft({ brand: d.brand, model: d.model, price_usd: d.priceUsd }, excluded).warnings;
  if (dry) {
    return json({ dry: true, total: p.rows.length, ok: ready.map((r) => ({ index: r.index, slug: r.d.slug, warnings: warn(r.d) })), skipped: skipped.sort((a, b) => a.index - b.index) });
  }
  if (!ready.length) return json({ batch: '', created: [], skipped: skipped.sort((a, b) => a.index - b.index), approved: [], failed: [] }, 200);

  const now = Date.now();
  const batch = p.source === 'import' ? `imp-${now}` : '';
  const ids = await insertDrafts(env.DB, { pieces: ready.map((r) => r.d), source: p.source, batch, label: p.label, actor: user.email, now });
  const created = [];
  ready.forEach((r, i) => (ids[i] === null ? skipped.push({ index: r.index, code: 'pending_exists', fields: { reference: 'taken' } }) : created.push({ index: r.index, id: ids[i] })));
  console.log(JSON.stringify({ msg: 'drafts.submitted', by: user.email, source: p.source, n: created.length, skipped: skipped.length }));

  const approved = [];
  const failed = [];
  if (p.autoApprove) {
    for (const c of created) {
      const out = await approveDraft(env.DB, { draft: await getDraftRow(env.DB, c.id), now: Math.max(Date.now(), now), actor: user.email });
      if (out.ok) approved.push({ id: c.id, itemId: out.itemId }); else failed.push({ id: c.id, code: out.code });
    }
  }
  return json({ batch, created, skipped: skipped.sort((a, b) => a.index - b.index), approved, failed }, 201);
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
    const draft = await getDraftRow(env.DB, id);
    if (!draft) { failed.push({ id, code: 'not_found' }); continue; }
    const out = await approveDraft(env.DB, { draft, now: Date.now(), actor: user.email });
    if (out.ok) approved.push({ id, itemId: out.itemId }); else failed.push({ id, code: out.code });
  }
  console.log(JSON.stringify({ msg: 'drafts.approved', by: user.email, n: approved.length, failed: failed.length }));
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
    if (await closeDraft(env.DB, { id, status: 'rejected', reason, actor: user.email, now: Date.now() })) rejected.push(id); else failed.push({ id, code: 'not_pending' });
  }
  return json({ rejected, failed });
}

/** Withdraw a pending draft: its submitter, or any owner. Nothing was in the catalog, so there is nothing to undo. */
async function withdrawDraft(request, env, id, user) {
  const draft = await getDraftRow(env.DB, id);
  if (!draft) return fail(404, 'not_found');
  if (!canDecide(user.role) && draft.submitted_by !== user.email) return fail(403, 'forbidden_role');
  if (!(await closeDraft(env.DB, { id, status: 'withdrawn', actor: user.email, now: Date.now() }))) return fail(409, 'not_pending');
  return json({ ok: true });
}

/** The photo of a pending draft (JPG or PNG, 6 MB; `?side=back|side|detail` for the others): stored where the approved piece's photo will live, and attached to the piece on approval. */
async function uploadDraftPhoto(request, env, id, user, side = 'front') {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  if (!canSubmit(user.role)) return fail(403, 'forbidden_role');
  const draft = await getDraftRow(env.DB, id);
  if (!draft) return fail(404, 'not_found');
  if (draft.status !== 'pending') return fail(409, 'not_pending');
  if (!canDecide(user.role) && draft.submitted_by !== user.email) return fail(403, 'forbidden_role');
  const img = await readWatchPhoto(request);
  if (img.err) return img.err;
  const { key } = watchPhotoKey(draft.slug, await shortHash(img.bytes), img.kind.ext, side);
  try {
    await env.PHOTOS.put(key, img.bytes, { httpMetadata: { contentType: img.kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  if (!(await setDraftPhoto(env.DB, { id, key, ext: img.kind.ext, bytes: img.bytes.length, side }))) return fail(409, 'not_pending');
  return json({ draft: presentDraft(await getDraftRow(env.DB, id), await disabledBrandKeys(env.DB, DEFAULT_EXCLUDED_BRANDS)) });
}

async function patchInventory(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parsePatch(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });

  const row = await getWatchRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const item = toItem(row);
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== item.updatedAt) return fail(409, 'conflict', { item });

  const changes = diff(item, p.d).map((c) => {
    const db = typeof c.new === 'boolean' ? (c.new ? 1 : 0) : c.new;
    return { column: c.column, field: c.field, value: db, eventOld: eventValue(c.old), eventNew: eventValue(c.new) };
  });
  const ctx = await loadCtx(env);
  if (!changes.length) return json({ item: present(row, ctx), changed: [], warnings: warningsFor(item, ctx.excluded) });

  const statusChange = changes.find((c) => c.column === 'status');
  const sold = statusChange ? (statusChange.value === 'Sold' ? 'set' : item.status === 'Sold' ? 'clear' : null) : null;
  const now = Math.max(Date.now(), item.updatedAt + 1);
  // Becoming Sold records the sale: the campaign it counts for (the piece listed in a published campaign whose window holds this moment) and the expected price.
  const salePlan = sold === 'set' ? await salePlanFor(env, { itemId: id, catalogPriceUsd: p.d.priceUsd ?? item.priceUsd, soldAt: now }) : undefined;
  const applied = await applyChanges(env.DB, { id, seenUpdatedAt: item.updatedAt, now, changes, actor: user.email, sold, salePlan });
  if (!applied) {
    const fresh = await getWatchRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toItem(fresh) : null });
  }
  const after = await getWatchRow(env.DB, id);
  const updated = toItem(after);
  return json({ item: present(after, ctx), changed: changes.map((c) => c.field), warnings: warningsFor(updated, ctx.excluded), ...(sold === 'set' ? { sale: await saleOf(env, id) } : {}) });
}

/**
 * "Eliminar pieza": owner only (roles.js). Only for a piece that never reached the site: Available, made in the panel (not part of the
 * original catalog), not on the published snapshot and not in a campaign. The body must repeat the id (`confirm`), so a stray request
 * cannot delete. The piece's own photo is removed from the media bucket; the edit history keeps a 'deleted' line and the id is never reused.
 */
async function deleteInventory(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  if (parsed.body?.confirm !== id) return fail(400, 'confirm_required');
  const row = await getWatchRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const ctx = parseMeta(await getMeta(env.DB, ['published_state', 'last_published_at']));
  if (row.status !== 'Available') return fail(409, 'delete_not_available');
  if (!(await madeInPanel(env.DB, id))) return fail(409, 'delete_original');
  if (ctx.published && Object.hasOwn(ctx.published, row.slug)) return fail(409, 'delete_published');
  if (await itemInCampaign(env.DB, id)) return fail(409, 'delete_in_campaign');
  const done = await deleteWatch(env.DB, { id, seenUpdatedAt: row.updated_at, now: Math.max(Date.now(), row.updated_at + 1), actor: user.email });
  if (!done) return fail(409, 'conflict');
  for (const key of [row.photo_key, row.photo_back_key, row.photo_side_key, row.photo_detail_key]) {
    if (!key || !env.PHOTOS) continue;
    try { await env.PHOTOS.delete(key); } catch (err) { console.error(JSON.stringify({ msg: 'admin.photo_delete_failed', err: String(err?.message || err) })); }
  }
  return json({ deleted: id });
}

// ── Contenido ──
async function listContent(request, env) {
  const rows = await listContentRows(env.DB);
  const collections = COLLECTIONS.map((c) => ({
    file: c.file, name: c.name, kind: c.kind, label: c.label,
    records: rows.filter((r) => r.file === c.file && r.export_name === c.name).map((r) => {
      const data = JSON.parse(r.data);
      return { key: r.key, position: r.position, label: recordLabel(data, r.key), warnings: warningsOf(data).length, updatedAt: r.updated_at };
    }),
  }));
  return json({ collections, publish: await publishState(env.DB, env) });
}

const presentRecord = (row) => {
  const data = JSON.parse(row.data);
  return { file: row.file, name: row.export_name, key: row.key, data, updatedAt: row.updated_at, updatedBy: row.updated_by, warnings: warningsOf(data) };
};

async function getContent(request, env, [file, name, key]) {
  if (!findCollection(file, name) || !KEY_RE.test(key)) return fail(404, 'not_found');
  const row = await getContentRow(env.DB, file, name, key);
  if (!row) return fail(404, 'not_found');
  const events = (await listContentEvents(env.DB, file, name, key)).map((e) => ({ field: e.field, old: JSON.parse(e.old_value), new: JSON.parse(e.new_value), actor: e.actor, at: e.at }));
  return json({ record: presentRecord(row), events });
}

async function patchContent(request, env, [file, name, key], user) {
  if (!findCollection(file, name) || !KEY_RE.test(key)) return fail(404, 'not_found');
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const row = await getContentRow(env.DB, file, name, key);
  if (!row) return fail(404, 'not_found');
  const existing = JSON.parse(row.data);
  const p = parseContentPatch(existing, parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== row.updated_at) return fail(409, 'conflict', { record: presentRecord(row) });

  const changes = changedFields(existing, p.d);
  if (!changes.length) return json({ record: presentRecord(row), changed: [] });
  const data = { ...existing, ...p.d };
  const now = Math.max(Date.now(), row.updated_at + 1);
  const applied = await applyContentChange(env.DB, { file, name, key, seenUpdatedAt: row.updated_at, now, data, changes, actor: user.email });
  if (!applied) {
    const fresh = await getContentRow(env.DB, file, name, key);
    return fail(409, 'conflict', { record: fresh ? presentRecord(fresh) : null });
  }
  return json({ record: presentRecord(await getContentRow(env.DB, file, name, key)), changed: changes.map((c) => c.field) });
}

// ── Campañas (seasonal landing pages) ──
const campaignOf = (r) => ({
  id: r.id, slug: r.slug, status: r.status,
  titleEs: r.title_es, titleEn: r.title_en, subtitleEs: r.subtitle_es, subtitleEn: r.subtitle_en,
  introEs: JSON.parse(r.intro_es), introEn: JSON.parse(r.intro_en), termsEs: JSON.parse(r.terms_es), termsEn: JSON.parse(r.terms_en),
  ctaLabelEs: r.cta_label_es, ctaLabelEn: r.cta_label_en, ctaMessageEs: r.cta_message_es, ctaMessageEn: r.cta_message_en,
  heroImage: r.hero_image, startsAt: r.starts_at ?? null, endsAt: r.ends_at ?? null,
  formEnabled: Boolean(r.form_enabled), formHeadingEs: r.form_heading_es, formHeadingEn: r.form_heading_en, formButtonEs: r.form_button_es, formButtonEn: r.form_button_en,
  formThanksEs: r.form_thanks_es, formThanksEn: r.form_thanks_en, formAskEmail: Boolean(r.form_ask_email), formAskMessage: Boolean(r.form_ask_message),
  createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by,
});

/**
 * Current price, status and on-site state of the listed pieces (watches and, in the second catalog, jewelry and gems), for the warnings
 * and the piece rows. Jewelry has no off-site rules (no price window, no excluded brand, no photo needed for a page), so it is on site.
 */
async function catalogFor(env, ids) {
  const ctx = await loadCtx(env);
  const [rows, jewels] = await Promise.all([getWatchRowsByIds(env.DB, ids), getJewelRowsByIds(env.DB, ids)]);
  return Object.fromEntries([
    ...rows.map((r) => {
      const item = toItem(r);
      return [item.id, { label: `${item.brand} ${item.model}`.trim(), priceUsd: item.priceUsd, status: item.status, onSite: onSite(item, ctx.published, ctx.lastPublishedAt, ctx.excluded).state !== 'off' }];
    }),
    ...jewels.map((r) => [r.id, { label: [r.title_es, r.reference].filter(Boolean).join(' · '), priceUsd: r.price_usd, status: r.status, onSite: true }]),
  ]);
}

/** Why a campaign cannot be deleted, or null when it can: only a draft that never reached the site and has no sign-ups. */
async function campaignDeleteBlock(env, row) {
  if (row.status !== 'draft') return 'campaign_not_draft';
  if (await campaignWasReady(env.DB, row.id)) return 'campaign_was_ready';
  if ((await countCampaignRegistrations(env.DB, row.id)) > 0) return 'campaign_has_registrations';
  if ((await countCampaignSpend(env.DB, row.id)) > 0) return 'campaign_has_spend';
  return null;
}

async function presentCampaign(env, row) {
  const campaign = campaignOf(row);
  const rows = await listCampaignItemRows(env.DB, row.id);
  const items = rows.map((r) => ({ itemId: r.item_id, priceUsd: r.price_usd, wasPriceUsd: r.was_price_usd }));
  const catalog = await catalogFor(env, items.map((i) => i.itemId));
  return {
    campaign, phase: phaseOf(campaign), deletable: (await campaignDeleteBlock(env, row)) === null,
    items: items.map((i) => ({ ...i, label: catalog[i.itemId]?.label ?? i.itemId, catalogPriceUsd: catalog[i.itemId]?.priceUsd ?? null, status: catalog[i.itemId]?.status ?? null, onSite: catalog[i.itemId]?.onSite ?? null })),
    warnings: campaignWarnings(campaign, items, catalog),
  };
}

async function listCampaigns(request, env) {
  const rows = await listCampaignRows(env.DB);
  return json({
    campaigns: rows.map((r) => {
      const c = campaignOf(r);
      return { id: c.id, slug: c.slug, status: c.status, phase: phaseOf(c), titleEs: c.titleEs, titleEn: c.titleEn, startsAt: c.startsAt, endsAt: c.endsAt, pieces: r.piece_count, updatedAt: c.updatedAt };
    }),
    publish: await publishState(env.DB, env),
  });
}

async function getCampaign(request, env, id) {
  const row = await getCampaignRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const events = (await listCampaignEvents(env.DB, id)).map((e) => ({ field: e.field, old: e.old_value && JSON.parse(e.old_value), new: e.new_value && JSON.parse(e.new_value), actor: e.actor, at: e.at }));
  return json({ ...(await presentCampaign(env, row)), events });
}

async function postCampaign(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseCampaign(parsed.body, { creating: true });
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const id = await createCampaign(env.DB, { d: p.d, now: Date.now(), actor: user.email });
  if (!id) return fail(409, 'slug_taken', { fields: { slug: 'taken' } });
  return json(await presentCampaign(env, await getCampaignRow(env.DB, id)), 201);
}

async function patchCampaign(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseCampaign(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getCampaignRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const existing = campaignOf(row);
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== row.updated_at) return fail(409, 'conflict', { campaign: existing });
  const changes = Object.entries(p.d).filter(([k, v]) => JSON.stringify(existing[k]) !== JSON.stringify(v)).map(([k, v]) => ({ field: k, old: existing[k], new: v }));
  if (!changes.length) return json({ ...(await presentCampaign(env, row)), changed: [] });
  const now = Math.max(Date.now(), row.updated_at + 1);
  if (!(await applyCampaignChange(env.DB, { id, seenUpdatedAt: row.updated_at, now, changes, actor: user.email }))) {
    const fresh = await getCampaignRow(env.DB, id);
    return fail(409, 'conflict', { campaign: fresh ? campaignOf(fresh) : null });
  }
  return json({ ...(await presentCampaign(env, await getCampaignRow(env.DB, id))), changed: changes.map((c) => c.field) });
}

/**
 * "Eliminar borrador": a draft that never was "Lista" and has no registrations. The body repeats the id (`confirm`) so a stray request
 * cannot delete. Anything that reached the site is archived instead (PATCH status 'archived'), never deleted.
 */
async function removeCampaign(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  if (parsed.body?.confirm !== id) return fail(400, 'confirm_required');
  const row = await getCampaignRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const block = await campaignDeleteBlock(env, row);
  if (block) return fail(409, block);
  if (!(await deleteCampaign(env.DB, { id, seenUpdatedAt: row.updated_at, now: Math.max(Date.now(), row.updated_at + 1), actor: user.email }))) return fail(409, 'conflict');
  return json({ deleted: id });
}

async function putCampaignItems(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseCampaignItems(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const expected = parsed.body.expectedUpdatedAt;
  if (expected != null && !(Number.isInteger(expected) && expected >= 0)) return fail(400, 'invalid', { fields: { expectedUpdatedAt: 'invalid' } });
  const row = await getCampaignRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (expected != null && expected !== row.updated_at) return fail(409, 'conflict', { campaign: campaignOf(row) });
  const known = await catalogFor(env, p.items.map((i) => i.itemId));
  const missing = p.items.filter((i) => !known[i.itemId]);
  if (missing.length) return fail(400, 'invalid', { fields: Object.fromEntries(missing.map((i) => [i.itemId, 'unknown_item'])) });
  const before = (await listCampaignItemRows(env.DB, id)).map((r) => ({ itemId: r.item_id, priceUsd: r.price_usd, wasPriceUsd: r.was_price_usd }));
  if (JSON.stringify(before) === JSON.stringify(p.items)) return json({ ...(await presentCampaign(env, row)), changed: [] });
  const now = Math.max(Date.now(), row.updated_at + 1);
  if (!(await replaceCampaignItems(env.DB, { id, seenUpdatedAt: row.updated_at, now, items: p.items, before, actor: user.email }))) {
    const fresh = await getCampaignRow(env.DB, id);
    return fail(409, 'conflict', { campaign: fresh ? campaignOf(fresh) : null });
  }
  return json({ ...(await presentCampaign(env, await getCampaignRow(env.DB, id))), changed: ['pieces'] });
}

// ── Registrations on a campaign page (personal data: owner and editor only, like the rest of Campañas) ──
async function listRegistrations(request, env, id) {
  if (!(await getCampaignRow(env.DB, id))) return fail(404, 'not_found');
  const rows = await listRegistrationRows(env.DB, id);
  return json({ registrations: rows.map(presentRegistration), counts: countByStatus(rows) });
}

/** One log line per download: who, which list, how many (never a name or a contact). Registrations also leave a history line on each campaign. */
const logDownload = (list, user, count) => console.log(JSON.stringify({ msg: 'clients.exported', list, by: user.email, count }));

async function exportClients(request, env, user) {
  const rows = await listClientRows(env.DB);
  logDownload('vip_clients', user, rows.length);
  return new Response(clientsCsv(rows), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="clientes-hunters.csv"' } });
}

async function exportAppointments(request, env, user) {
  const rows = await listAppointmentRows(env.DB);
  logDownload('appointments', user, rows.length);
  return new Response(appointmentsCsv(rows), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="citas.csv"' } });
}

async function exportAllRegistrations(request, env, user) {
  const rows = await listAllRegistrationRows(env.DB);
  const now = Date.now();
  const per = new Map();
  for (const r of rows) per.set(r.campaign_id, (per.get(r.campaign_id) || 0) + 1);
  for (const [campaignId, count] of per) await logRegistrationsExport(env.DB, { campaignId, count, now, actor: user.email });
  logDownload('campaign_registrations', user, rows.length);
  return new Response(registrationsCsv(rows, { withCampaign: true }), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="registros-de-campanas.csv"' } });
}

/**
 * Clientes > "Por responder": what is waiting for an answer and what is coming up, in one read. Each block is personal data and is drawn
 * only for the roles that may open its own list (appointments and consultas: owner and sales; registrations and VIP: owner and editor).
 */
async function getClientsTodo(env, user) {
  const now = Date.now();
  const roleCan = (area) => can(user.role, 'GET', `/admin/api/${area}`);
  const out = { now, lists: [] };
  if (roleCan('leads')) {
    const rows = await listAppointmentRows(env.DB);
    const waiting = rows.filter((r) => r.status === 'requested');
    const upcoming = rows.filter((r) => r.status === 'confirmed' && r.slot_start > now).sort((a, b) => a.slot_start - b.slot_start);
    out.appointments = { waiting: waiting.length, items: waiting.slice(0, 5).map(presentAppointment), upcomingCount: upcoming.length, upcoming: upcoming.slice(0, 5).map(presentAppointment) };
    out.lists.push('appointments');
  }
  if (roleCan('consultas')) {
    const rows = (await listConsultaRows(env.DB, 500)).filter((r) => r.status === 'new');
    out.consultas = { waiting: rows.length, items: rows.slice(0, 5).map(presentConsulta) };
    out.lists.push('consultas');
  }
  if (roleCan('campaigns')) {
    const rows = (await listAllRegistrationRows(env.DB, 1000)).filter((r) => r.status === 'new');
    out.registrations = { waiting: rows.length, items: rows.slice(0, 5).map((r) => ({ ...presentRegistration(r), campaignId: r.campaign_id, campaign: r.campaign_title || r.campaign_slug || r.campaign_id })) };
    out.lists.push('registrations');
  }
  if (roleCan('vip')) {
    const signups = await listPendingRequestRows(env.DB);
    out.vip = { clients: (await listClientRows(env.DB)).length, requests: { waiting: signups.length, items: signups.slice(0, 5).map((r) => ({ name: r.name, createdAt: r.created_at })) } };
    out.lists.push('vip');
  }
  return json(out);
}

async function exportRegistrations(request, env, id, user) {
  const campaign = await getCampaignRow(env.DB, id);
  if (!campaign) return fail(404, 'not_found');
  const rows = await listRegistrationRows(env.DB, id);
  await logRegistrationsExport(env.DB, { campaignId: id, count: rows.length, now: Date.now(), actor: user.email });
  return new Response(registrationsCsv(rows), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="registros-${campaign.slug}.csv"` },
  });
}

async function patchRegistration(request, env, id, rid, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseRegistrationPatch(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getRegistrationRow(env.DB, id, rid);
  if (!row) return fail(404, 'not_found');
  if (row.status !== p.status) await setRegistrationStatus(env.DB, { campaignId: id, id: rid, status: p.status, now: Date.now(), actor: user.email });
  return json({ registration: presentRegistration(await getRegistrationRow(env.DB, id, rid) ?? row) });
}

async function removeRegistration(request, env, id, rid, user) {
  if (!(await deleteRegistration(env.DB, { campaignId: id, id: rid, now: Date.now(), actor: user.email }))) return fail(404, 'not_found');
  return json({ ok: true });
}

// ── "Comparte tu pieza" consultations (personal data: owner and sales). The person's words are never edited; only the status moves. ──
async function listConsultas(request, env) {
  const rows = await listConsultaRows(env.DB);
  return json({ consultas: rows.map(presentConsulta), counts: countConsultas(rows), now: Date.now() });
}

async function exportConsultas(request, env, user) {
  const rows = await listConsultaRows(env.DB, 5000);
  // The download is personal data, so it leaves a trace of who and when (a count, never a name or contact).
  console.log(JSON.stringify({ msg: 'consultas.exported', by: user.email, count: rows.length }));
  return new Response(consultasCsv(rows), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="consultas.csv"' },
  });
}

async function patchConsulta(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseConsultaPatch(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getConsultaRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (row.status !== p.status) await setConsultaStatus(env.DB, { id, status: p.status, now: Date.now(), actor: user.email });
  return json({ consulta: presentConsulta(await getConsultaRow(env.DB, id) ?? row) });
}

async function removeConsulta(request, env, id, user) {
  if (!(await deleteConsulta(env.DB, id))) return fail(404, 'not_found');
  console.log(JSON.stringify({ msg: 'consultas.deleted', by: user.email, id })); // an ARCO cancellation: who and which row, never what it said
  return json({ ok: true });
}

// ── Appointments (personal data: owner and sales, the people who meet the client; the editor never sees them) ──
async function listAppointments(request, env) {
  const rows = await listAppointmentRows(env.DB);
  return json({ appointments: rows.map(presentAppointment), counts: countApptStatus(rows), capacity: CAPACITY, now: Date.now() });
}

async function postAppointment(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const now = Date.now();
  const p = parseNewAppointment(parsed.body, now);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const id = await createAppointment(env.DB, { a: p.value, actor: user.email, now, capacity: CAPACITY });
  if (id == null) return fail(409, (await confirmedInSlot(env.DB, p.value.slot)) >= CAPACITY ? 'slot_taken' : 'appointment_repeat');
  return json({ appointment: presentAppointment(await getAppointmentRow(env.DB, id)) }, 201);
}

async function patchAppointment(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseAppointmentPatch(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getAppointmentRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const now = Date.now();
  if (p.status && p.status !== row.status) {
    if (!TRANSITIONS[row.status]?.includes(p.status)) return fail(409, 'invalid_transition');
    const changed = await setAppointmentStatus(env.DB, { id, from: row.status, to: p.status, now, actor: user.email, capacity: CAPACITY });
    if (!changed) {
      // Either the slot is full (or already started), or somebody else just moved it.
      const fresh = await getAppointmentRow(env.DB, id);
      if (!fresh) return fail(404, 'not_found');
      if (p.status === 'confirmed' && fresh.status === 'requested') {
        return fail(409, fresh.slot_start <= now ? 'slot_past' : (await confirmedInSlot(env.DB, fresh.slot_start)) >= CAPACITY ? 'slot_full' : 'conflict');
      }
      return fail(409, 'conflict', { appointment: presentAppointment(fresh) });
    }
  }
  if (p.quote) {
    if (row.kind !== 'sell') return fail(400, 'invalid', { fields: { quote: 'sell_only' } });
    await setAppointmentQuote(env.DB, { id, quote: p.quote, now, actor: user.email });
  }
  return json({ appointment: presentAppointment(await getAppointmentRow(env.DB, id)) });
}

async function removeAppointment(request, env, id, user) {
  if (!(await deleteAppointment(env.DB, { id, now: Date.now(), actor: user.email }))) return fail(404, 'not_found');
  return json({ ok: true });
}

// ── VIP menu: invites (a code per client, shown once) and the private entries (owner and editor only) ──
async function listVip(request, env) {
  const now = Date.now();
  const [invites, entries, clients, purchases] = await Promise.all([listInviteRows(env.DB), listEntryRows(env.DB), listClientRows(env.DB), listPurchaseRows(env.DB)]);
  const requests = await listPendingRequestRows(env.DB);
  const presented = invites.map((r) => presentInvite(r, now));
  const byClient = (id) => presented.filter((i) => i.clientId === id).map(({ id: iid, state, createdAt, expiresAt, uses, lastSeenAt }) => ({ id: iid, state, createdAt, expiresAt, uses, lastSeenAt }));
  return json({
    invites: presented, entries: entries.map(presentEntry), now, emailConsentText: EMAIL_CONSENT_TEXT,
    requests: requests.map((r) => presentRequest(r, clients.filter((c) => c.whatsapp && phoneDigits(c.whatsapp) === r.whatsapp))),
    privateCatalog: await countCatalog(env.DB, now),
    groupLink: (await listSettingRows(env.DB)).find((r) => r.key === GROUP_KEY)?.value ?? '',
    signupLinks: (await listSignupLinkRows(env.DB)).map((r) => presentSignupLink(r, now)),
    clients: clients.map((c) => presentClient(c, purchases.filter((p) => p.client_id === c.id), byClient(c.id))),
  });
}

/** Approve a sign-up: it becomes a VIP client and gets its invitation in the same step. The code is shown once, as with any invitation. */
async function approveSignup(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const now = Date.now();
  const p = parseInvite({ label: 'web', days: parsed.body?.days }, now);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const row = await getRequestRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (row.status !== 'pending') return fail(409, 'request_not_pending');
  // Already in the list (same WhatsApp, however it was typed): the oldest record is used.
  const known = (await listClientRows(env.DB)).filter((c) => c.whatsapp && phoneDigits(c.whatsapp) === row.whatsapp).sort((a, b) => a.id - b.id)[0];
  const clientId = known
    ? ((await approveIntoClient(env.DB, { row, client: known, actor: user.email, now })) ? known.id : null)
    : await approveRequest(env.DB, { row, actor: user.email, now });
  if (!clientId) return fail(409, 'request_not_pending');
  const client = await getClientRow(env.DB, clientId);
  const code = newCode();
  await createInvite(env.DB, { codeHash: await hashCode(code), label: client.name, clientId, expiresAt: p.expiresAt, actor: user.email, now });
  return json({ client: presentClient(client), existing: Boolean(known), code: formatCode(code), link: inviteLink(code), expiresAt: p.expiresAt, email: 'not_requested' }, 201);
}

/** A personal sign-up link: it only accepts the WhatsApp number given here, once. The code is shown once and stored only as a hash. */
async function postSignupLink(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const now = Date.now();
  const p = parseInvite({ label: parsed.body?.name, days: parsed.body?.days }, now);
  const whatsapp = phoneDigits(parsed.body?.whatsapp);
  const fields = { ...(p.err?.fields.label ? { name: 'invalid' } : {}), ...(p.err?.fields.days ? { days: 'invalid' } : {}), ...(whatsapp ? {} : { whatsapp: 'invalid' }) };
  if (Object.keys(fields).length) return fail(400, 'invalid', { fields });
  const code = newCode();
  await createSignupLink(env.DB, { codeHash: await hashJoinCode(code), name: p.label, whatsapp, expiresAt: p.expiresAt, actor: user.email, now });
  return json({ name: p.label, whatsapp, link: joinLink(code), expiresAt: p.expiresAt }, 201);
}

async function deleteSignupLink(env, id) {
  return (await revokeSignupLink(env.DB, { id, now: Date.now() })) ? json({ ok: true }) : fail(404, 'not_found');
}

async function putGroupLink(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const url = parseGroupLink(parsed.body?.url);
  if (url === null) return fail(400, 'invalid', { fields: { url: 'invalid' } });
  await saveSettings(env.DB, { sets: url ? { [GROUP_KEY]: url } : {}, clears: url ? [] : [GROUP_KEY], actor: user.email, now: Date.now() });
  return json({ groupLink: url });
}

async function rejectSignup(request, env, id, user) {
  return (await rejectRequest(env.DB, { id, actor: user.email, now: Date.now() })) ? json({ ok: true }) : fail(409, 'request_not_pending');
}

async function postClient(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parseClient(parsed.body, { creating: true });
  if (d.err) return fail(d.err.status, d.err.code, { fields: d.err.fields });
  const id = await createClient(env.DB, { d, actor: user.email, now: Date.now() });
  return json({ client: presentClient(await getClientRow(env.DB, id)) }, 201);
}

async function patchClient(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parseClient(parsed.body, { partial: true });
  if (d.err) return fail(d.err.status, d.err.code, { fields: d.err.fields });
  if (!(await updateClient(env.DB, { id, d, actor: user.email, now: Date.now() }))) return fail(404, 'not_found');
  return json({ client: presentClient(await getClientRow(env.DB, id)) });
}

async function removeClient(request, env, id, user) {
  return (await deleteClient(env.DB, { id, actor: user.email, now: Date.now() })) ? json({ ok: true }) : fail(404, 'not_found');
}

async function postPurchase(request, env, clientId, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parsePurchase(parsed.body);
  if (d.err) return fail(d.err.status, d.err.code, { fields: d.err.fields });
  const id = await addPurchase(env.DB, { clientId, d, actor: user.email, now: Date.now() });
  return id ? json({ id }, 201) : fail(404, 'not_found');
}

async function removePurchase(request, env, clientId, id, user) {
  return (await deletePurchase(env.DB, { clientId, id, actor: user.email, now: Date.now() })) ? json({ ok: true }) : fail(404, 'not_found');
}

async function postInvite(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const now = Date.now();
  const p = parseInvite(parsed.body, now);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  let label = p.label;
  let client = null;
  if (p.clientId !== null) {
    client = await getClientRow(env.DB, p.clientId);
    if (!client) return fail(400, 'invalid', { fields: { clientId: 'not_found' } });
    label = client.name; // the invite carries the client's name as its note; deleting the client wipes it
  }
  const code = newCode();
  const link = inviteLink(code);
  const id = await createInvite(env.DB, { codeHash: await hashCode(code), label, clientId: p.clientId, expiresAt: p.expiresAt, actor: user.email, now });
  // E-mail is optional and never blocks the invite: the link is made first, then sent only to a client with an address, a recorded consent
  // and no opt-out. The answer says what happened ('not_requested' | 'not_allowed' | 'skipped' | 'sent' | 'failed'); a failure leaves the link to copy.
  let email = 'not_requested';
  if (client && parsed.body.sendEmail === true) {
    if (!isEmailable(client)) email = 'not_allowed';
    else {
      email = await sendMail(env, inviteMail(client, link));
      if (email !== 'skipped') await logEmailSends(env.DB, [{ clientId: client.id, status: email }], { kind: 'invite', batch: '', actor: user.email, now });
    }
  }
  // The code exists in clear only in this response. It is never stored, logged or shown again.
  return json({ id, code: formatCode(code), link, expiresAt: p.expiresAt, email }, 201);
}

/**
 * A catalog announcement to the VIP clients who may be e-mailed. Without `confirm` it only lists who would get it (names and a masked address);
 * with `confirm` it sends the next MAX_PER_SEND not yet sent for this `batch` and says how many are left, so a long list never e-mails anyone twice.
 */
async function postAnnouncement(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const a = parseAnnouncement(parsed.body);
  if (a.err) return fail(a.err.status, a.err.code, { fields: a.err.fields });
  const [list, blocked] = await Promise.all([listEmailableClients(env.DB, a.batch), countEmailBlocked(env.DB)]);
  const configured = Boolean(env.RESEND_API_KEY && env.VIP_MAIL_FROM);
  if (!a.confirm) {
    return json({ configured, total: list.length, perSend: MAX_PER_SEND, blocked: { noEmail: blocked.no_email ?? 0, noConsent: blocked.no_consent ?? 0, optedOut: blocked.opted_out ?? 0 }, recipients: list.slice(0, 200).map((c) => ({ id: c.id, name: c.name, to: maskEmail(c.email) })) });
  }
  if (!configured) return fail(409, 'mail_not_configured');
  const results = [];
  for (const c of list.slice(0, MAX_PER_SEND)) results.push({ clientId: c.id, status: (await sendMail(env, announcementMail(c, a))) === 'sent' ? 'sent' : 'failed' });
  await logEmailSends(env.DB, results, { kind: 'announcement', batch: a.batch, actor: user.email, now: Date.now() });
  const sent = results.filter((r) => r.status === 'sent').length;
  return json({ sent, failed: results.length - sent, remaining: list.length - sent });
}

async function revoke(request, env, id, user) {
  return (await revokeInvite(env.DB, { id, actor: user.email, now: Date.now() })) ? json({ ok: true }) : fail(404, 'not_found');
}

async function postEntry(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parseEntry(parsed.body);
  if (d.err) return fail(d.err.status, d.err.code, { fields: d.err.fields });
  const id = await createEntry(env.DB, { d, actor: user.email, now: Date.now() });
  return json({ entry: presentEntry(await getEntryRow(env.DB, id)) }, 201);
}

async function patchEntry(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parseEntry(parsed.body, { partial: true });
  if (d.err) return fail(d.err.status, d.err.code, { fields: d.err.fields });
  if (!(await updateEntry(env.DB, { id, d, actor: user.email, now: Date.now() }))) return fail(404, 'not_found');
  return json({ entry: presentEntry(await getEntryRow(env.DB, id)) });
}

async function removeEntry(request, env, id, user) {
  return (await deleteEntry(env.DB, { id, actor: user.email, now: Date.now() })) ? json({ ok: true }) : fail(404, 'not_found');
}

/** Jewelry and gems to the private menu: which piece codes are there already (GET), and copy pieces in (POST { ids: ['pj-001'] } or { all: true }). */
async function vipFromJewelry(request, env, user) {
  if (request.method !== 'POST') return json({ refs: [...(await vipJewelRefs(env.DB))] });
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const b = parsed.body;
  const rows = await listJewelRows(env.DB);
  let pick;
  if (b && b.all === true) pick = rows;
  else if (b && Array.isArray(b.ids) && b.ids.length && b.ids.length <= 500 && b.ids.every((i) => typeof i === 'string' && /^p[jg]-\d{3,}$/.test(i))) {
    const want = new Set(b.ids);
    pick = rows.filter((r) => want.has(r.id));
  } else return fail(400, 'invalid', { fields: { ids: 'invalid' } });
  const out = await copyJewelsToVip(env.DB, { jewels: pick.map(toJewel), actor: user.email, now: Date.now() });
  console.log(JSON.stringify({ msg: 'vip.jewelry_copied', by: user.email, added: out.added.length, existing: out.existing.length, skipped: out.skipped.length }));
  return json(out);
}

async function uploadVipImage(request, env, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  if (Number(request.headers.get('Content-Length')) > MAX_IMAGE_BYTES) return fail(413, 'image_too_large');
  const bytes = await readBounded(request);
  if (bytes === null) return fail(413, 'image_too_large');
  if (!bytes.length) return fail(400, 'empty_image');
  const kind = sniffImage(bytes);
  if (!kind) return fail(415, 'unsupported_image');
  const { key, url } = vipImageKey(await shortHash(bytes), kind.ext);
  try {
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  await logVipImage(env.DB, { key, bytes: bytes.length, actor: user.email, now: Date.now() });
  return json({ url, key, bytes: bytes.length, type: kind.type });
}

// ── Campaign image: the raw file is the request body; it goes to the media bucket under campaigns/<slug>/ ──
// Content-addressed: the name is a hash of the bytes, so the same picture is one object and an old page never changes under a visitor.
// An upload alone changes no page: the campaign's image field only changes when its form is saved.
async function uploadCampaignImage(request, env, id, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  const row = await getCampaignRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (Number(request.headers.get('Content-Length')) > MAX_IMAGE_BYTES) return fail(413, 'image_too_large');
  const bytes = await readBounded(request);
  if (bytes === null) return fail(413, 'image_too_large');
  if (!bytes.length) return fail(400, 'empty_image');
  const kind = sniffImage(bytes);
  if (!kind) return fail(415, 'unsupported_image');
  const { key, url } = campaignImageKey(row.slug, await shortHash(bytes), kind.ext);
  try {
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  await logCampaignEvent(env.DB, { campaignId: id, field: 'image_uploaded', newValue: { key, bytes: bytes.length }, actor: user.email, now: Date.now() });
  return json({ url, key, bytes: bytes.length, type: kind.type });
}

/** What the next Publicar will change in the watch catalog. Read-only; any role that may publish may look. */
async function getPublishPreview(env) {
  const [rows, ctx, state] = await Promise.all([listWatchRows(env.DB), loadCtx(env), publishState(env.DB, env)]);
  return json({ ...state, preview: publishPreview(rows, ctx.published, ctx.lastPublishedAt, ctx.excluded) });
}

async function publishNow(request, env, user) {
  const r = await dispatchPublish(env.DB, env);
  if (!r.ok) return fail(r.status, r.code, r.githubStatus ? { githubStatus: r.githubStatus } : {});
  console.log(JSON.stringify({ msg: 'publish.dispatched', by: user.email }));
  return json({ ok: true, at: r.at }, 202);
}

const WEEK_MS = 7 * 24 * 3600_000;
const DAY_MS = 24 * 3600_000;

/** "Próximamente": the team's manual entries, plus campaigns and waiting pieces read from their own tables (read-only here). */
async function listPipeline(request, env) {
  const now = Date.now();
  const [rows, camps, batches] = await Promise.all([listPipelineRows(env.DB), listCampaignRows(env.DB), listPendingBatches(env.DB)]);
  const campaigns = camps
    .map((c) => ({ c, phase: phaseOf({ status: c.status, startsAt: c.starts_at, endsAt: c.ends_at }, now) }))
    .filter(({ phase }) => phase !== 'archived' && phase !== 'ended')
    .map(({ c, phase }) => presentCampaignRow(c, phase));
  return json({
    now,
    today: dayOf(now),
    items: rows.map(presentPipeline),
    campaigns,
    batches: batches.map((b) => ({ label: b.batch_label || '', source: b.source, count: b.n, since: b.since })),
  });
}

async function postPipeline(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parsePipeline(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const id = await createPipelineItem(env.DB, { d: p.d, actor: user.email, now: Date.now() });
  return json({ item: presentPipeline(await getPipelineRow(env.DB, id)) }, 201);
}

async function patchPipeline(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parsePipeline(parsed.body, { partial: true });
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  if (!(await updatePipelineItem(env.DB, { id, d: p.d, actor: user.email, now: Date.now() }))) return fail(404, 'not_found');
  return json({ item: presentPipeline(await getPipelineRow(env.DB, id)) });
}

async function removePipeline(request, env, id) {
  return (await deletePipelineItem(env.DB, id)) ? json({ ok: true }) : fail(404, 'not_found');
}

/**
 * The landing screen. Every number comes from D1; a block that has no source yet says so (`connected: false`) instead of showing
 * a made-up figure. Blocks a role may not use are left out, the same way the tabs are.
 */
async function getSummary(env, user) {
  const now = Date.now();
  const roleCan = (area) => can(user.role, 'GET', `/admin/api/${area}`);
  const [counts, recent, meta, brands, soldTimes] = await Promise.all([
    countWatchesByStatus(env.DB),
    listRecentNewPieces(env.DB, now - 2 * WEEK_MS),
    getMeta(env.DB, ['last_change_at', 'last_published_at']),
    countWatchesByBrandStatus(env.DB),
    listSoldTimes(env.DB, dailyCounts([], now).monthStart),
  ]);
  const by = Object.fromEntries(counts.map((r) => [r.status, r.n]));
  const out = {
    now,
    inventory: {
      available: by.Available || 0, reserved: by.Reserved || 0, sold: by.Sold || 0,
      newPieces: recent.map((r) => ({ id: r.id, title: [r.brand, r.model, r.reference].filter(Boolean).join(' '), status: r.status, priceUsd: r.price_usd, createdAt: r.created_at, hasPhoto: Boolean(r.has_photo) })),
      unpublished: Number(meta.last_change_at || 0) > Number(meta.last_published_at || 0),
    },
    // The Resumen charts. Brands: every watch brand with its counts per status. Sold: pieces (watches, jewelry and gems) per day whose "sold"
    // date falls in the current month in Panama time: { monthStart, today, days: [n, ...] }.
    charts: { brands, sold: dailyCounts(soldTimes, now) },
  };
  if (roleCan('leads')) {
    const [c, rows] = await Promise.all([countOpenPurchases(env.DB, now), listOpenPurchases(env.DB)]);
    // `requested`: every kind (sell and viewing) still waiting for an answer. `calendar`: the slots of the Escritorio calendar (the month before, this one and the next, whole), only when, what kind and what status: never a name, a number or a piece.
    const [requested, slots, next] = await Promise.all([countRequestedAppointments(env.DB), listCalendarAppointments(env.DB, now - 62 * DAY_MS, now + 93 * DAY_MS), listUpcomingAppointments(env.DB, now, now + 15 * DAY_MS)]);
    // `next`: the list "Próximas citas" of the Escritorio (the screen keeps the 14 Panama days that count). It carries names: the same roles open Citas, which shows more.
    out.appointments = { requested, calendar: slots.map((r) => ({ slotStart: r.slot_start, kind: r.kind, status: r.status })), next: next.map((r) => ({ id: r.id, kind: r.kind, piece: r.piece, slotStart: r.slot_start, name: r.name, status: r.status })) };
    out.purchases = {
      requested: c?.requested || 0, upcoming: c?.upcoming || 0, unquoted: c?.unquoted || 0,
      next: rows.map((r) => ({ id: r.id, piece: r.piece, slotStart: r.slot_start, status: r.status, quoted: r.quote_usd != null })),
    };
  }
  if (roleCan('consultas')) out.consultas = { new: await countNewConsultas(env.DB) };
  if (roleCan('vip')) out.privateCatalog = await countCatalog(env.DB, now);
  // The second catalog (jewelry and gems), apart from the watches above.
  {
    const [jc, jr] = await Promise.all([countJewelsByStatus(env.DB), listRecentNewJewels(env.DB, now - 2 * WEEK_MS)]);
    const jby = Object.fromEntries(jc.map((r) => [r.status, r.n]));
    out.jewelry = {
      available: jby.Available || 0, reserved: jby.Reserved || 0, sold: jby.Sold || 0,
      newPieces: jr.map((r) => ({ id: r.id, title: [r.title_es, r.reference].filter(Boolean).join(' '), status: r.status, priceUsd: r.price_usd, createdAt: r.created_at, hasPhoto: Boolean(r.has_photo) })),
    };
  }
  if (roleCan('drafts')) out.drafts = { pending: await countPendingDrafts(env.DB) };
  if (roleCan('jewelry-drafts')) { const n = await countPendingJewelDrafts(env.DB); out.jewelryDrafts = { pending: n.jewelry, gems: n.gem }; }
  if (roleCan('collectible-drafts')) out.collectibleDrafts = { pending: await countPendingCollectibleDrafts(env.DB) };
  if (roleCan('campaigns')) {
    const rows = await listCampaignRows(env.DB);
    const latest = rows[0];
    out.campaigns = {
      total: rows.length,
      // Every campaign with a window that is not archived, for the calendar (drafts too: the screen marks them as drafts).
      list: rows.filter((r) => r.status !== 'archived' && r.starts_at != null && r.ends_at != null)
        .map((r) => ({ id: r.id, title: r.title_es || r.slug, startsAt: r.starts_at, endsAt: r.ends_at, phase: phaseOf({ status: r.status, startsAt: r.starts_at, endsAt: r.ends_at }, now) })),
      latest: latest ? { id: latest.id, title: latest.title_es || latest.slug, status: latest.status, startsAt: latest.starts_at, endsAt: latest.ends_at, phase: phaseOf({ status: latest.status, startsAt: latest.starts_at, endsAt: latest.ends_at }, now) } : null,
    };
  }
  // Ventas (owner only: money numbers): what was sold in the last 4 weeks and so far, the ad spend and the ROAS.
  if (roleCan('sales-report')) {
    const first = weekList(now, 4).at(-1);
    const [rows, all] = await Promise.all([salesReportRows(env.DB, weekStartMs(first), first), salesAllTime(env.DB)]);
    out.sales = deskSales(buildSalesReport(now, 4, rows), all);
  }
  return json(out);
}

/** Returns a Response, or a `fail(...)` object that index.js turns into a Spanish refusal. */
export async function handleApi(request, env, user, url) {
  const path = url.pathname;
  const method = request.method;
  const GET = method === 'GET' || method === 'HEAD';

  if (path === '/admin/api/me' && GET) {
    return json({ email: user.email, role: user.role, roleLabel: ROLE_LABEL[user.role], tabs: tabsFor(user.role), dev: Boolean(user.dev) });
  }
  if (!env.DB) return fail(503, 'db_not_configured');
  if (path === '/admin/api/summary' && GET) return getSummary(env, user);

  if (path === '/admin/api/pipeline' && GET) return listPipeline(request, env);
  if (path === '/admin/api/pipeline' && method === 'POST') return postPipeline(request, env, user);
  const pi = path.match(/^\/admin\/api\/pipeline\/(\d{1,12})$/);
  if (pi) {
    if (method === 'PATCH') return patchPipeline(request, env, Number(pi[1]), user);
    if (method === 'DELETE') return removePipeline(request, env, Number(pi[1]));
    return fail(405, 'method_not_allowed');
  }
  // Ubicaciones and the shop code, shared by the three inventories.
  const storage = await handleStorage(request, env, user, path);
  if (storage) return storage;
  // The second catalog (jewelry and gems): its own routes, its own file. Returns null when the path is not one of its.
  const jewelry = await handleJewelry(request, env, user, path, url);
  if (jewelry) return jewelry;
  // The third catalog (collectibles: coins, banknotes, medals): same shape, its own file.
  const collectibles = await handleCollectibles(request, env, user, path, url);
  if (collectibles) return collectibles;
  // Campaign measurement (sales, spend, results): who sees the money is decided in roles.js.
  const measure = await handleSales(request, env, user, path);
  if (measure) return measure;
  if (path === '/admin/api/brands') {
    if (GET) return listBrands(env);
    if (method === 'PUT') return putBrand(request, env, user);
    if (method === 'DELETE') return removeBrand(url, env, user);
    return fail(405, 'method_not_allowed');
  }
  // Lealtad (3.0): points, in-store purchases, certificates, settings. Its own routes, its own file.
  const loyalty = await handleLoyalty(request, env, user, path, url);
  if (loyalty) return loyalty;
  // Clientes > Perfiles: read-only, filtered by role in the handler.
  const people = await handlePeople(request, env, user, path);
  if (people) return people;
  // La carrera de Nugget (3.0): skins, the weekly table, the weekly award, the rules of the game.
  const game = await handleGame(request, env, user, path, url);
  if (game) return game;
  if (path === '/admin/api/inventory' && GET) return listInventory(request, env);
  if (path === '/admin/api/inventory' && method === 'POST') return postInventory(request, env, user);
  if (path === '/admin/api/drafts' && GET) return listDrafts(request, env, user);
  if (path === '/admin/api/drafts' && method === 'POST') return postDrafts(request, env, user, url.searchParams.get('dry') === '1');
  if (path === '/admin/api/drafts/approve') return method === 'POST' ? approveDrafts(request, env, user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/drafts/reject') return method === 'POST' ? rejectDrafts(request, env, user) : fail(405, 'method_not_allowed');
  const dr = path.match(/^\/admin\/api\/drafts\/(\d{1,12})(\/photo)?$/);
  if (dr) {
    if (dr[2]) {
      if (method !== 'PUT') return fail(405, 'method_not_allowed');
      const s = photoSide(url);
      return s.err || uploadDraftPhoto(request, env, Number(dr[1]), user, s.side);
    }
    return method === 'DELETE' ? withdrawDraft(request, env, Number(dr[1]), user) : fail(405, 'method_not_allowed');
  }
  const ph = path.match(/^\/admin\/api\/photos\/([^/]+)$/);
  if (ph) {
    if (!ITEM_ID_RE.test(ph[1])) return fail(404, 'not_found');
    if (method !== 'PUT') return fail(405, 'method_not_allowed');
    const s = photoSide(url);
    return s.err || uploadWatchPhoto(request, env, ph[1], user, s.side);
  }
  const m = path.match(/^\/admin\/api\/inventory\/([^/]+)$/);
  if (m) {
    if (!ITEM_ID_RE.test(m[1])) return fail(404, 'not_found');
    if (GET) return getInventory(request, env, m[1]);
    if (method === 'PATCH') return patchInventory(request, env, m[1], user);
    if (method === 'DELETE') return deleteInventory(request, env, m[1], user);
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/content' && GET) return listContent(request, env);
  const c = path.match(/^\/admin\/api\/content\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (c) {
    const ref = [c[1], c[2], c[3]];
    if (GET) return getContent(request, env, ref);
    if (method === 'PATCH') return patchContent(request, env, ref, user);
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/campaigns' && GET) return listCampaigns(request, env);
  if (path === '/admin/api/campaigns' && method === 'POST') return postCampaign(request, env, user);
  const up = path.match(/^\/admin\/api\/upload\/campaigns\/([^/]+)$/);
  if (up) {
    if (!CAMPAIGN_ID_RE.test(up[1])) return fail(404, 'not_found');
    return method === 'PUT' ? uploadCampaignImage(request, env, up[1], user) : fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/campaigns/registrations.csv') return GET ? exportAllRegistrations(request, env, user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/clients/todo') return GET ? getClientsTodo(env, user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/vip/clients.csv') return GET ? exportClients(request, env, user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/leads/appointments.csv') return GET ? exportAppointments(request, env, user) : fail(405, 'method_not_allowed');
  const rg = path.match(/^\/admin\/api\/campaigns\/([^/]+)\/registrations(\.csv|\/(\d{1,12}))?$/);
  if (rg) {
    if (!CAMPAIGN_ID_RE.test(rg[1])) return fail(404, 'not_found');
    if (rg[2] === '.csv') return GET ? exportRegistrations(request, env, rg[1], user) : fail(405, 'method_not_allowed');
    if (rg[3]) {
      if (method === 'PATCH') return patchRegistration(request, env, rg[1], Number(rg[3]), user);
      if (method === 'DELETE') return removeRegistration(request, env, rg[1], Number(rg[3]), user);
      return fail(405, 'method_not_allowed');
    }
    return GET ? listRegistrations(request, env, rg[1]) : fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/vip' && GET) return listVip(request, env);
  if (path === '/admin/api/vip/invites' && method === 'POST') return postInvite(request, env, user);
  const vi = path.match(/^\/admin\/api\/vip\/invites\/(\d{1,12})\/revoke$/);
  if (vi) return method === 'POST' ? revoke(request, env, Number(vi[1]), user) : fail(405, 'method_not_allowed');
  if (path === '/admin/api/vip/announcements' && method === 'POST') return postAnnouncement(request, env, user);
  if (path === '/admin/api/vip/group-link' && method === 'PUT') return putGroupLink(request, env, user);
  if (path === '/admin/api/vip/join-links' && method === 'POST') return postSignupLink(request, env, user);
  const vj = path.match(/^\/admin\/api\/vip\/join-links\/(\d{1,12})\/revoke$/);
  if (vj && method === 'POST') return deleteSignupLink(env, Number(vj[1]));
  const vq = path.match(/^\/admin\/api\/vip\/requests\/(\d{1,12})\/(approve|reject)$/);
  if (vq) return method !== 'POST' ? fail(405, 'method_not_allowed') : vq[2] === 'approve' ? approveSignup(request, env, Number(vq[1]), user) : rejectSignup(request, env, Number(vq[1]), user);
  if (path === '/admin/api/vip/clients' && method === 'POST') return postClient(request, env, user);
  const vc = path.match(/^\/admin\/api\/vip\/clients\/(\d{1,12})$/);
  if (vc) {
    if (method === 'PATCH') return patchClient(request, env, Number(vc[1]), user);
    if (method === 'DELETE') return removeClient(request, env, Number(vc[1]), user);
    return fail(405, 'method_not_allowed');
  }
  const vp = path.match(/^\/admin\/api\/vip\/clients\/(\d{1,12})\/purchases(?:\/(\d{1,12}))?$/);
  if (vp) {
    if (!vp[2] && method === 'POST') return postPurchase(request, env, Number(vp[1]), user);
    if (vp[2] && method === 'DELETE') return removePurchase(request, env, Number(vp[1]), Number(vp[2]), user);
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/vip/entries' && method === 'POST') return postEntry(request, env, user);
  const ve = path.match(/^\/admin\/api\/vip\/entries\/(\d{1,12})$/);
  if (ve) {
    if (method === 'PATCH') return patchEntry(request, env, Number(ve[1]), user);
    if (method === 'DELETE') return removeEntry(request, env, Number(ve[1]), user);
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/vip/from-jewelry' && (GET || method === 'POST')) return vipFromJewelry(request, env, user);
  if (path === '/admin/api/vip/upload' && method === 'PUT') return uploadVipImage(request, env, user);
  if (path === '/admin/api/consultas/export' && GET) return exportConsultas(request, env, user);
  const cs = path.match(/^\/admin\/api\/consultas(?:\/(\d{1,12}))?$/);
  if (cs) {
    if (!cs[1]) return GET ? listConsultas(request, env) : fail(405, 'method_not_allowed');
    if (method === 'PATCH') return patchConsulta(request, env, Number(cs[1]), user);
    if (method === 'DELETE') return removeConsulta(request, env, Number(cs[1]), user);
    return fail(405, 'method_not_allowed');
  }
  const ap = path.match(/^\/admin\/api\/leads\/appointments(?:\/(\d{1,12}))?$/);
  if (ap) {
    if (!ap[1]) return GET ? listAppointments(request, env) : method === 'POST' ? postAppointment(request, env, user) : fail(405, 'method_not_allowed');
    if (method === 'PATCH') return patchAppointment(request, env, Number(ap[1]), user);
    if (method === 'DELETE') return removeAppointment(request, env, Number(ap[1]), user);
    return fail(405, 'method_not_allowed');
  }
  const cm = path.match(/^\/admin\/api\/campaigns\/([^/]+)(\/items)?$/);
  if (cm) {
    if (!CAMPAIGN_ID_RE.test(cm[1])) return fail(404, 'not_found');
    if (cm[2]) return method === 'PUT' ? putCampaignItems(request, env, cm[1], user) : fail(405, 'method_not_allowed');
    if (GET) return getCampaign(request, env, cm[1]);
    if (method === 'PATCH') return patchCampaign(request, env, cm[1], user);
    if (method === 'DELETE') return removeCampaign(request, env, cm[1], user);
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/publish/preview' && GET) return getPublishPreview(env);
  if (path === '/admin/api/publish' && GET) return json(await publishState(env.DB, env));
  if (path === '/admin/api/publish' && method === 'POST') return publishNow(request, env, user);
  return fail(404, 'not_found');
}
