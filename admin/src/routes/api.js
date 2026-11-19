// The admin JSON API. Authentication, host, role and CSRF are decided in index.js before anything here runs.
import {
  applyCampaignChange, applyChanges, applyContentChange, createCampaign, createWatch, setWatchPhoto, getCampaignRow, getContentRow, getMeta, getWatchRow, getWatchRowsByIds,
  confirmedInSlot, createEntry, createInvite, deleteAppointment, deleteEntry, getEntryRow, listEntryRows, listInviteRows, logVipImage, revokeInvite, updateEntry, deleteRegistration, getAppointmentRow, getRegistrationRow, listAppointmentRows, setAppointmentQuote, setAppointmentStatus, listCampaignEvents, listCampaignItemRows, listCampaignRows, listContentEvents, listContentRows, listEvents,
  listRecentNewPieces, countWatchesByStatus, listOpenPurchases, countOpenPurchases, listRegistrationRows, listWatchRows, logCampaignEvent, logRegistrationsExport, replaceCampaignItems, setRegistrationStatus,
} from '../lib/admin-db.js';
import { MAX_IMAGE_BYTES, WATCH_PHOTO_EXT, campaignImageKey, readBounded, shortHash, sniffImage, vipImageKey, watchPhotoKey } from '../lib/uploads.js';
import { formatCode, hashCode, inviteLink, newCode, parseEntry, parseInvite, presentEntry, presentInvite } from '../lib/vip.js';
import { CAPACITY, TRANSITIONS, countByStatus as countApptStatus, parseAppointmentPatch, presentAppointment } from '../lib/appointments.js';
import { countByStatus, parseRegistrationPatch, presentRegistration, registrationsCsv } from '../lib/registrations.js';
import { ID_RE as CAMPAIGN_ID_RE, campaignWarnings, parseCampaign, parseCampaignItems, phaseOf } from '../lib/campaigns.js';
import { COLLECTIONS, KEY_RE, changedFields, findCollection, parseContentPatch, recordLabel, warningsOf } from '../lib/content.js';
import { diff, eventValue, onSite, parseNewItem, parsePatch, toItem, warningsFor } from '../lib/inventory.js';
import { dispatchPublish, publishState } from '../lib/publish.js';
import { ROLE_LABEL, can, tabsFor } from '../lib/roles.js';

const MAX_BODY = 16 * 1024;
const ITEM_ID_RE = /^[a-z0-9-]{3,24}$/;

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

export const fail = (status, error, extra = {}) => ({ __fail: true, status, error, ...extra });

/** Read a small JSON body. Returns { body } or { err }. */
async function readJson(request) {
  if (!String(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return { err: fail(415, 'bad_json') };
  const text = await request.text();
  if (text.length > MAX_BODY) return { err: fail(413, 'body_too_large') };
  try { return { body: JSON.parse(text) }; } catch { return { err: fail(400, 'bad_json') }; }
}

function parseMeta(m) {
  let published = null;
  try { published = m.published_state ? JSON.parse(m.published_state) : null; } catch { published = null; }
  return { published, lastPublishedAt: m.last_published_at ? Number(m.last_published_at) : null };
}

const present = (row, ctx) => {
  const item = toItem(row);
  return { ...item, onSite: onSite(item, ctx.published, ctx.lastPublishedAt) };
};

async function listInventory(request, env) {
  const [rows, m, pub] = await Promise.all([
    listWatchRows(env.DB),
    getMeta(env.DB, ['published_state', 'last_published_at']),
    publishState(env.DB, env),
  ]);
  const ctx = parseMeta(m);
  return json({ items: rows.map((r) => present(r, ctx)), publish: pub });
}

async function getInventory(request, env, id) {
  const row = await getWatchRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const ctx = parseMeta(await getMeta(env.DB, ['published_state', 'last_published_at']));
  const events = (await listEvents(env.DB, id)).map((e) => ({ field: e.field, old: e.old_value, new: e.new_value, actor: e.actor, at: e.at }));
  return json({ item: present(row, ctx), events });
}

/** "Nueva pieza": owner and editor. The piece is saved as typed; it reaches the site on the next Publicar, and only once it has a photo. */
async function postInventory(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseNewItem(parsed.body, user.role);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const id = await createWatch(env.DB, { d: p.d, now: Date.now(), actor: user.email });
  if (!id) return fail(409, 'slug_taken', { fields: { reference: 'taken' } });
  const row = await getWatchRow(env.DB, id);
  const ctx = parseMeta(await getMeta(env.DB, ['published_state', 'last_published_at']));
  const item = present(row, ctx);
  return json({ item, warnings: [...warningsFor(toItem(row)), ...(item.photo ? [] : ['off_site:no_photo'])] }, 201);
}

/**
 * A piece's catalog photo: the raw file is the request body (JPG or PNG, 6 MB), stored as watches/<slug>/<hash>.<ext> in the media
 * bucket and recorded in item_photos. Owner and editor (the `photos` area). The next Publicar copies it into the site.
 */
async function uploadWatchPhoto(request, env, id, user) {
  if (!env.PHOTOS) return fail(503, 'photos_not_configured');
  const row = await getWatchRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  if (Number(request.headers.get('Content-Length')) > MAX_IMAGE_BYTES) return fail(413, 'image_too_large');
  const bytes = await readBounded(request);
  if (bytes === null) return fail(413, 'image_too_large');
  if (!bytes.length) return fail(400, 'empty_image');
  const kind = sniffImage(bytes);
  if (!kind) return fail(415, 'unsupported_image');
  if (!WATCH_PHOTO_EXT.includes(kind.ext)) return fail(415, 'unsupported_watch_photo');
  const { key } = watchPhotoKey(row.slug, await shortHash(bytes), kind.ext);
  try {
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' } });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.upload_failed', err: String(err?.message || err) }));
    return fail(502, 'storage_error');
  }
  const now = Math.max(Date.now(), row.updated_at + 1);
  const ok = await setWatchPhoto(env.DB, { id, seenUpdatedAt: row.updated_at, now, key, ext: kind.ext, bytes: bytes.length, actor: user.email, oldKey: row.photo_key });
  if (!ok) {
    const fresh = await getWatchRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toItem(fresh) : null });
  }
  const after = await getWatchRow(env.DB, id);
  const ctx = parseMeta(await getMeta(env.DB, ['published_state', 'last_published_at']));
  return json({ item: present(after, ctx), bytes: bytes.length, type: kind.type });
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
  const ctx = parseMeta(await getMeta(env.DB, ['published_state', 'last_published_at']));
  if (!changes.length) return json({ item: present(row, ctx), changed: [], warnings: warningsFor(item) });

  const statusChange = changes.find((c) => c.column === 'status');
  const sold = statusChange ? (statusChange.value === 'Sold' ? 'set' : item.status === 'Sold' ? 'clear' : null) : null;
  const now = Math.max(Date.now(), item.updatedAt + 1);
  const applied = await applyChanges(env.DB, { id, seenUpdatedAt: item.updatedAt, now, changes, actor: user.email, sold });
  if (!applied) {
    const fresh = await getWatchRow(env.DB, id);
    return fail(409, 'conflict', { item: fresh ? toItem(fresh) : null });
  }
  const after = await getWatchRow(env.DB, id);
  const updated = toItem(after);
  return json({ item: present(after, ctx), changed: changes.map((c) => c.field), warnings: warningsFor(updated) });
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

/** Current price, status and on-site state of the listed watches, for the warnings and the piece rows. */
async function catalogFor(env, ids) {
  const ctx = parseMeta(await getMeta(env.DB, ['published_state', 'last_published_at']));
  const rows = await getWatchRowsByIds(env.DB, ids);
  return Object.fromEntries(rows.map((r) => {
    const item = toItem(r);
    return [item.id, { label: `${item.brand} ${item.model}`.trim(), priceUsd: item.priceUsd, status: item.status, onSite: onSite(item, ctx.published, ctx.lastPublishedAt).state !== 'off' }];
  }));
}

async function presentCampaign(env, row) {
  const campaign = campaignOf(row);
  const rows = await listCampaignItemRows(env.DB, row.id);
  const items = rows.map((r) => ({ itemId: r.item_id, priceUsd: r.price_usd, wasPriceUsd: r.was_price_usd }));
  const catalog = await catalogFor(env, items.map((i) => i.itemId));
  return {
    campaign, phase: phaseOf(campaign),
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

// ── Appointments (personal data: owner and sales, the people who meet the client; the editor never sees them) ──
async function listAppointments(request, env) {
  const rows = await listAppointmentRows(env.DB);
  return json({ appointments: rows.map(presentAppointment), counts: countApptStatus(rows), capacity: CAPACITY, now: Date.now() });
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
  const [invites, entries] = await Promise.all([listInviteRows(env.DB), listEntryRows(env.DB)]);
  return json({ invites: invites.map((r) => presentInvite(r, now)), entries: entries.map(presentEntry), now });
}

async function postInvite(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const now = Date.now();
  const p = parseInvite(parsed.body, now);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const code = newCode();
  const id = await createInvite(env.DB, { codeHash: await hashCode(code), label: p.label, expiresAt: p.expiresAt, actor: user.email, now });
  // The code exists in clear only in this response. It is never stored, logged or shown again.
  return json({ id, code: formatCode(code), link: inviteLink(code), expiresAt: p.expiresAt }, 201);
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

async function publishNow(request, env, user) {
  const r = await dispatchPublish(env.DB, env);
  if (!r.ok) return fail(r.status, r.code, r.githubStatus ? { githubStatus: r.githubStatus } : {});
  console.log(JSON.stringify({ msg: 'publish.dispatched', by: user.email }));
  return json({ ok: true, at: r.at }, 202);
}

const WEEK_MS = 7 * 24 * 3600_000;

/**
 * The landing screen. Every number comes from D1; a block that has no source yet says so (`connected: false`) instead of showing
 * a made-up figure. Blocks a role may not use are left out, the same way the tabs are.
 */
async function getSummary(env, user) {
  const now = Date.now();
  const roleCan = (area) => can(user.role, 'GET', `/admin/api/${area}`);
  const [counts, recent, meta] = await Promise.all([
    countWatchesByStatus(env.DB),
    listRecentNewPieces(env.DB, now - 2 * WEEK_MS),
    getMeta(env.DB, ['last_change_at', 'last_published_at']),
  ]);
  const by = Object.fromEntries(counts.map((r) => [r.status, r.n]));
  const out = {
    now,
    inventory: {
      available: by.Available || 0, reserved: by.Reserved || 0, sold: by.Sold || 0,
      newPieces: recent.map((r) => ({ id: r.id, title: [r.brand, r.model, r.reference].filter(Boolean).join(' '), status: r.status, priceUsd: r.price_usd, createdAt: r.created_at, hasPhoto: Boolean(r.has_photo) })),
      unpublished: Number(meta.last_change_at || 0) > Number(meta.last_published_at || 0),
    },
    visits: { connected: false },     // no analytics source is wired to the admin yet
    prospects: { connected: false },  // Quilate and Buril exist only as demos; there is no lead table to read
  };
  if (roleCan('leads')) {
    const [c, rows] = await Promise.all([countOpenPurchases(env.DB, now), listOpenPurchases(env.DB)]);
    out.purchases = {
      requested: c?.requested || 0, upcoming: c?.upcoming || 0, unquoted: c?.unquoted || 0,
      next: rows.map((r) => ({ id: r.id, piece: r.piece, slotStart: r.slot_start, status: r.status, quoted: r.quote_usd != null })),
    };
  }
  if (roleCan('campaigns')) {
    const rows = await listCampaignRows(env.DB);
    const latest = rows[0];
    out.campaigns = {
      total: rows.length,
      latest: latest ? { id: latest.id, title: latest.title_es || latest.slug, status: latest.status, phase: phaseOf({ status: latest.status, startsAt: latest.starts_at, endsAt: latest.ends_at }, now) } : null,
    };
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

  if (path === '/admin/api/inventory' && GET) return listInventory(request, env);
  if (path === '/admin/api/inventory' && method === 'POST') return postInventory(request, env, user);
  const ph = path.match(/^\/admin\/api\/photos\/([^/]+)$/);
  if (ph) {
    if (!ITEM_ID_RE.test(ph[1])) return fail(404, 'not_found');
    return method === 'PUT' ? uploadWatchPhoto(request, env, ph[1], user) : fail(405, 'method_not_allowed');
  }
  const m = path.match(/^\/admin\/api\/inventory\/([^/]+)$/);
  if (m) {
    if (!ITEM_ID_RE.test(m[1])) return fail(404, 'not_found');
    if (GET) return getInventory(request, env, m[1]);
    if (method === 'PATCH') return patchInventory(request, env, m[1], user);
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
  if (path === '/admin/api/vip/entries' && method === 'POST') return postEntry(request, env, user);
  const ve = path.match(/^\/admin\/api\/vip\/entries\/(\d{1,12})$/);
  if (ve) {
    if (method === 'PATCH') return patchEntry(request, env, Number(ve[1]), user);
    if (method === 'DELETE') return removeEntry(request, env, Number(ve[1]), user);
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/vip/upload' && method === 'PUT') return uploadVipImage(request, env, user);
  const ap = path.match(/^\/admin\/api\/leads\/appointments(?:\/(\d{1,12}))?$/);
  if (ap) {
    if (!ap[1]) return GET ? listAppointments(request, env) : fail(405, 'method_not_allowed');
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
    return fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/publish' && GET) return json(await publishState(env.DB, env));
  if (path === '/admin/api/publish' && method === 'POST') return publishNow(request, env, user);
  return fail(404, 'not_found');
}
