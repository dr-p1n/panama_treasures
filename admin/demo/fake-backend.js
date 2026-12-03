// Demo backend: the real admin UI talks to this instead of the Worker. Nothing leaves the browser.
// It reuses the Worker's own rules (roles, patch validation, diff, on-site badges, copy lint) so the demo
// refuses and warns exactly like the real panel; only storage (an in-memory object instead of D1) and
// Publicar (simulated) are different. Spanish messages come from the Worker's messages.js.
import { can, tabsFor, ROLE_LABEL } from '../src/lib/roles.js';
import { messageFor } from '../src/lib/messages.js';
import { diff, eventValue, onSite, parsePatch, toItem, warningsFor } from '../src/lib/inventory.js';
import { publishPreview } from '../src/lib/publish.js';
import { parseClient } from '../src/lib/vip.js';
import { canDecide, parseDraftBatch, parseIds, presentDraft } from '../src/lib/drafts.js';
import { presentJewelDraft } from '../src/lib/jewelry-drafts.js';
import { toJewel } from '../src/lib/jewelry.js';
import { dailyCounts } from '../src/lib/charts.js';
import { KEY_RE, changedFields, findCollection, COLLECTIONS, parseContentPatch, recordLabel, warningsOf } from '../src/lib/content.js';

const DEMO_EMAIL = { owner: 'propietario@ejemplo.com', editor: 'editor@ejemplo.com', sales: 'ventas@ejemplo.com' };
const SPEC_COLUMNS = ['brand', 'model', 'reference', 'movement', 'case_size_mm', 'has_box', 'has_papers'];

let seed = null;
let db = null;
let role = 'owner';
let vipRefs = new Set(['PJ-001']); // piece codes already copied into the private menu (the demo keeps them in memory)

const clone = (v) => JSON.parse(JSON.stringify(v));

export function resetDemo() {
  const now = Date.now();
  vipRefs = new Set(['PJ-001']);
  const published = {};
  for (const r of seed.items) published[r.slug] = { s: r.status, p: r.price_usd, b: Boolean(r.has_box), a: Boolean(r.has_papers) };
  const base = now - 2 * 24 * 3600 * 1000; // "the last publish was two days ago"
  db = {
    items: seed.items.map((r) => ({ ...r, updated_at: base - 1000 })),
    events: [],
    content: seed.content.map((r) => ({ ...r, data: clone(r.data), updated_at: base - 1000, updated_by: 'seed' })),
    contentEvents: [],
    // Invented pieces waiting for approval (watches, jewelry and a gem), so "Por aprobar > Todas" has something to show.
    drafts: [
      { id: 1, status: 'pending', source: 'manual', batch: '', batch_label: '', slug: 'demo-tudor-black-bay-58', brand: 'Ejemplo: Tudor', model: 'Black Bay 58', reference: '79030N', movement: 'Automatic', case_size_mm: 39, has_box: 1, has_papers: 1, price_usd: 3800, item_status: 'Available', photo_key: null, submitted_by: 'editor@ejemplo.com', submitted_at: now - 5 * 3_600_000, decided_by: null, decided_at: null, reject_reason: '', item_id: null },
      { id: 2, status: 'pending', source: 'import', batch: 'imp-demo', batch_label: 'novedades-diciembre.xlsx', slug: 'demo-seiko-presage', brand: 'Ejemplo: Seiko', model: 'Presage', reference: 'SRPB41', movement: 'Automatic', case_size_mm: 40.5, has_box: 1, has_papers: 0, price_usd: 420, item_status: 'Available', photo_key: 'demo-seiko.svg', submitted_by: 'editor@ejemplo.com', submitted_at: now - 3 * 3_600_000, decided_by: null, decided_at: null, reject_reason: '', item_id: null },
      { id: 3, status: 'pending', source: 'import', batch: 'imp-demo', batch_label: 'novedades-diciembre.xlsx', slug: 'demo-orient-bambino', brand: 'Ejemplo: Orient', model: 'Bambino', reference: 'RA-AC0M', movement: 'Automatic', case_size_mm: 40.5, has_box: 0, has_papers: 0, price_usd: 250, item_status: 'Available', photo_key: null, submitted_by: 'editor@ejemplo.com', submitted_at: now - 3 * 3_600_000, decided_by: null, decided_at: null, reject_reason: '', item_id: null },
    ],
    jewelDrafts: [
      { id: 1, status: 'pending', source: 'manual', batch: '', batch_label: '', slug: 'demo-anillo-oro', category: 'ring', title_es: 'Ejemplo: Anillo de oro 18k', title_en: '', reference: '', material: 'Oro 18k', weight_g: 4.2, stones: '', has_certificate: 0, has_box: 1, price_usd: 1450, item_status: 'Available', photo_key: 'demo-anillo.svg', submitted_by: 'editor@ejemplo.com', submitted_at: now - 4 * 3_600_000, decided_by: null, decided_at: null, reject_reason: '', item_id: null },
      { id: 2, status: 'pending', source: 'import', batch: 'imp-demo-gemas', batch_label: 'gemas.csv', slug: 'demo-esmeralda', category: 'gem', title_es: 'Ejemplo: Esmeralda 1.2 ct', title_en: '', reference: '', material: 'Esmeralda', weight_g: 0.24, stones: '', has_certificate: 1, has_box: 0, price_usd: 2100, item_status: 'Available', photo_key: 'demo-esmeralda.svg', submitted_by: 'editor@ejemplo.com', submitted_at: now - 2 * 3_600_000, decided_by: null, decided_at: null, reject_reason: '', item_id: null },
      { id: 3, status: 'rejected', source: 'manual', batch: '', batch_label: '', slug: 'demo-collar', category: 'necklace', title_es: 'Ejemplo: Collar de perlas', title_en: '', reference: '', material: 'Perlas', weight_g: 18, stones: '', has_certificate: 0, has_box: 0, price_usd: 380, item_status: 'Available', photo_key: null, submitted_by: 'editor@ejemplo.com', submitted_at: now - 30 * 3_600_000, decided_by: 'propietario@ejemplo.com', decided_at: now - 20 * 3_600_000, reject_reason: 'Falta el precio final', item_id: null },
      { id: 4, status: 'approved', source: 'import', batch: 'imp-demo-joyas', batch_label: 'joyas.xlsx', slug: 'demo-collar-perlas', category: 'necklace', title_es: 'Ejemplo: Collar de perlas', title_en: '', reference: '', material: 'Perlas', weight_g: 18, stones: '', has_certificate: 0, has_box: 0, price_usd: 380, item_status: 'Available', photo_key: null, submitted_by: 'editor@ejemplo.com', submitted_at: now - 50 * 3_600_000, decided_by: 'propietario@ejemplo.com', decided_at: now - 40 * 3_600_000, reject_reason: '', item_id: 'pj-001' },
      { id: 5, status: 'approved', source: 'import', batch: 'imp-demo-joyas', batch_label: 'joyas.xlsx', slug: 'demo-pulsera-oro', category: 'bracelet', title_es: 'Ejemplo: Pulsera de oro', title_en: '', reference: '', material: 'Oro 14k', weight_g: 9, stones: '', has_certificate: 0, has_box: 1, price_usd: 920, item_status: 'Available', photo_key: null, submitted_by: 'editor@ejemplo.com', submitted_at: now - 50 * 3_600_000, decided_by: 'propietario@ejemplo.com', decided_at: now - 39 * 3_600_000, reject_reason: '', item_id: 'pj-002' },
    ],
    jewelItems: [
      { id: 'pj-001', slug: 'demo-collar-perlas', kind: 'jewelry', status: 'Available', price_usd: 380, sort_order: 1, updated_at: base, created_at: base, sold_at: null, category: 'necklace', title_es: 'Ejemplo: Collar de perlas', title_en: '', reference: '', material: 'Perlas', weight_g: 18, stones: '', has_certificate: 0, has_box: 0, photo_key: 'demo-collar.svg', photo_at: base },
      { id: 'pj-002', slug: 'demo-pulsera-oro', kind: 'jewelry', status: 'Available', price_usd: 920, sort_order: 2, updated_at: base, created_at: base, sold_at: null, category: 'bracelet', title_es: 'Ejemplo: Pulsera de oro', title_en: '', reference: '', material: 'Oro 14k', weight_g: 9, stones: '', has_certificate: 0, has_box: 1, photo_key: null, photo_at: null },
      { id: 'pg-001', slug: 'demo-zafiro', kind: 'gem', status: 'Available', price_usd: 1850, sort_order: 3, updated_at: base, created_at: base, sold_at: null, category: 'gem', title_es: 'Ejemplo: Zafiro 1.5 ct', title_en: '', reference: '', material: 'Zafiro', weight_g: 0.3, stones: '', has_certificate: 1, has_box: 0, photo_key: 'demo-zafiro.svg', photo_at: base },
    ],
    meta: { last_change_at: base - 1000, last_published_at: base, published_state: published },
  };
}

export const getRole = () => role;
export const setRole = (r) => { role = r; };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
const refuse = (status, error, extra = {}) => json({ error, message: messageFor(error), ...extra }, status);

const publishState = () => ({
  configured: true, // the demo pretends Publicar works
  lastChangeAt: db.meta.last_change_at,
  lastPublishedAt: db.meta.last_published_at,
  lastDispatchAt: null,
  unpublished: db.meta.last_change_at != null && db.meta.last_change_at > db.meta.last_published_at,
});

const present = (row) => {
  const item = toItem(row);
  // Demo only: the first two watches get an invented grey tile as their uploaded photo; the others show the public site's photo, if it loads.
  const demoIdx = db.items.indexOf(row);
  if (demoIdx >= 0 && demoIdx < 2 && !item.photo) item.photo = { key: 'demo-reloj.svg', url: demoPhoto('demo-reloj.svg'), uploadedAt: null };
  return { ...item, onSite: onSite(item, db.meta.published_state, db.meta.last_published_at) };
};

/** The approval queue, in memory: the Worker's own validation and rules, rows kept as D1 would (snake_case). */
function demoDrafts(path, method, init) {
  const actor = DEMO_EMAIL[role];
  const live = db.items.map((r) => r.slug);
  const pendingSlugs = () => db.drafts.filter((d) => d.status === 'pending').map((d) => d.slug);
  if (path === '/admin/api/drafts' && (method === 'GET' || method === 'HEAD')) {
    const decided = db.drafts.filter((d) => d.status !== 'pending').sort((a, b) => (b.decided_at || 0) - (a.decided_at || 0)).slice(0, 50);
    return json({ pending: db.drafts.filter((d) => d.status === 'pending').map((d) => withDemoPhoto(presentDraft(d))), decided: decided.map((d) => withDemoPhoto(presentDraft(d))), canDecide: canDecide(role) });
  }
  if (path === '/admin/api/drafts' && method === 'POST') {
    const body = readBody(init);
    if (body === undefined) return refuse(400, 'bad_json');
    const p = parseDraftBatch(body, role);
    if (p.err) return refuse(p.err.status, p.err.code, { fields: p.err.fields });
    const skipped = p.rows.filter((r) => r.error).map((r) => ({ index: r.index, ...r.error }));
    const ready = [];
    for (const r of p.rows.filter((x) => x.d)) {
      if (live.includes(r.d.slug)) skipped.push({ index: r.index, code: 'exists', fields: { reference: 'taken' } });
      else if (pendingSlugs().includes(r.d.slug)) skipped.push({ index: r.index, code: 'pending_exists', fields: { reference: 'taken' } });
      else ready.push(r);
    }
    skipped.sort((a, b) => a.index - b.index);
    if (init.dry) return json({ dry: true, total: p.rows.length, ok: ready.map((r) => ({ index: r.index, slug: r.d.slug, warnings: presentDraft({ brand: r.d.brand, model: r.d.model, price_usd: r.d.priceUsd }).warnings })), skipped });
    const now = Date.now();
    const batch = p.source === 'import' ? `imp-${now}` : '';
    const created = ready.map((r) => {
      const id = (db.drafts.at(-1)?.id || 0) + 1;
      db.drafts.push({ id, status: 'pending', source: p.source, batch, batch_label: p.label, slug: r.d.slug, brand: r.d.brand, model: r.d.model, reference: r.d.reference,
        movement: r.d.movement, case_size_mm: r.d.caseSizeMm, has_box: r.d.hasBox ? 1 : 0, has_papers: r.d.hasPapers ? 1 : 0, price_usd: r.d.priceUsd,
        item_status: r.d.status, photo_key: null, submitted_by: actor, submitted_at: now, decided_by: null, decided_at: null, reject_reason: '', item_id: null });
      return { index: r.index, id };
    });
    const approved = p.autoApprove ? created.map((c) => ({ id: c.id, itemId: approveDemo(c.id, actor) })) : [];
    return json({ batch, created, skipped, approved, failed: [] }, 201);
  }
  if (path === '/admin/api/drafts/approve' && method === 'POST') {
    const ids = parseIds(readBody(init));
    if (!ids) return refuse(400, 'invalid', { fields: { ids: 'invalid' } });
    const out = { approved: [], failed: [] };
    for (const id of ids) {
      const itemId = approveDemo(id, actor);
      if (itemId) out.approved.push({ id, itemId }); else out.failed.push({ id, code: 'not_pending' });
    }
    return json(out);
  }
  if (path === '/admin/api/drafts/reject' && method === 'POST') {
    const body = readBody(init);
    const ids = parseIds(body);
    if (!ids) return refuse(400, 'invalid', { fields: { ids: 'invalid' } });
    const out = { rejected: [], failed: [] };
    for (const id of ids) {
      const d = db.drafts.find((x) => x.id === id && x.status === 'pending');
      if (!d) { out.failed.push({ id, code: 'not_pending' }); continue; }
      Object.assign(d, { status: 'rejected', reject_reason: String(body.reason || '').slice(0, 200), decided_by: actor, decided_at: Date.now() });
      out.rejected.push(id);
    }
    return json(out);
  }
  const m = path.match(/^\/admin\/api\/drafts\/(\d+)$/);
  if (m && method === 'DELETE') {
    const d = db.drafts.find((x) => x.id === Number(m[1]));
    if (!d) return refuse(404, 'not_found');
    if (!canDecide(role) && d.submitted_by !== actor) return refuse(403, 'forbidden_role');
    if (d.status !== 'pending') return refuse(409, 'not_pending');
    Object.assign(d, { status: 'withdrawn', decided_by: actor, decided_at: Date.now() });
    return json({ ok: true });
  }
  return refuse(404, 'not_found');
}

/** An invented grey tile standing in for a photo: a draft or piece whose photo_key starts with "demo-" gets one instead of the media host's URL. */
const demoPhoto = (key) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect width="400" height="500" fill="#2a2b2f"/><circle cx="200" cy="230" r="${key.includes('anillo') ? 46 : 80}" fill="none" stroke="#9ca0a6" stroke-width="14"/><rect x="170" y="${key.includes('anillo') ? 120 : 90}" width="60" height="24" rx="6" fill="#9ca0a6"/></svg>`)}`;
const withDemoPhoto = (p) => (p.photo?.key?.startsWith('demo-') ? { ...p, photo: { ...p.photo, url: demoPhoto(p.photo.key) } } : p);

/** The jewelry and gem queue in memory (same table, two screens): list, approve, reject, withdraw. Saving a photo is not part of the demo. */
function demoJewelDrafts(path, method, init) {
  const actor = DEMO_EMAIL[role];
  const kindOk = (d) => !init.kind || (init.kind === 'gem') === (d.category === 'gem');
  if (path === '/admin/api/jewelry-drafts' && (method === 'GET' || method === 'HEAD')) {
    const decided = db.jewelDrafts.filter((d) => d.status !== 'pending' && kindOk(d)).sort((a, b) => (b.decided_at || 0) - (a.decided_at || 0));
    return json({ pending: db.jewelDrafts.filter((d) => d.status === 'pending' && kindOk(d)).map((d) => withDemoPhoto(presentJewelDraft(d))), decided: decided.map((d) => withDemoPhoto(presentJewelDraft(d))), canDecide: canDecide(role) });
  }
  if ((path === '/admin/api/jewelry-drafts/approve' || path === '/admin/api/jewelry-drafts/reject') && method === 'POST') {
    if (!canDecide(role)) return refuse(403, 'forbidden_role');
    const body = readBody(init);
    const ids = parseIds(body);
    if (!ids) return refuse(400, 'invalid', { fields: { ids: 'invalid' } });
    const approving = path.endsWith('/approve');
    const out = approving ? { approved: [], failed: [] } : { rejected: [], failed: [] };
    for (const id of ids) {
      const d = db.jewelDrafts.find((x) => x.id === id && x.status === 'pending');
      if (!d) { out.failed.push({ id, code: 'not_pending' }); continue; }
      let itemId = null;
      if (approving) { // the piece enters the demo inventory with the next pj- code, so it can be copied into the private menu
        const n = Math.max(0, ...db.jewelItems.map((r) => Number(String(r.id).replace(/\D/g, '')) || 0)) + 1;
        itemId = `${d.category === 'gem' ? 'pg' : 'pj'}-${String(n).padStart(3, '0')}`;
        const now = Date.now();
        db.jewelItems.push({ id: itemId, slug: d.slug, kind: d.category === 'gem' ? 'gem' : 'jewelry', status: d.item_status, price_usd: d.price_usd, sort_order: n, updated_at: now, created_at: now, sold_at: null,
          category: d.category, title_es: d.title_es, title_en: d.title_en, reference: d.reference, material: d.material, weight_g: d.weight_g, stones: d.stones, has_certificate: d.has_certificate, has_box: d.has_box, photo_key: d.photo_key, photo_at: d.photo_key ? now : null });
      }
      Object.assign(d, { status: approving ? 'approved' : 'rejected', reject_reason: approving ? '' : String(body.reason || '').slice(0, 200), decided_by: actor, decided_at: Date.now(), item_id: itemId });
      (approving ? out.approved : out.rejected).push(approving ? { id, itemId } : id);
    }
    if (approving && body.addToVip === true && out.approved.length) out.vip = copyToVipDemo(out.approved.map((a) => a.itemId));
    return json(out);
  }
  const m = path.match(/^\/admin\/api\/jewelry-drafts\/(\d+)$/);
  if (m && method === 'DELETE') {
    const d = db.jewelDrafts.find((x) => x.id === Number(m[1]));
    if (!d) return refuse(404, 'not_found');
    if (!canDecide(role) && d.submitted_by !== actor) return refuse(403, 'forbidden_role');
    if (d.status !== 'pending') return refuse(409, 'not_pending');
    Object.assign(d, { status: 'withdrawn', decided_by: actor, decided_at: Date.now() });
    return json({ ok: true });
  }
  return refuse(404, 'not_found');
}

/** "Agregar al menú privado" in memory: the same answer shape as the server ({ added, existing, skipped } as piece codes). Sold pieces are skipped. */
function copyToVipDemo(ids) {
  const out = { added: [], existing: [], skipped: [] };
  for (const id of ids) {
    const code = String(id).toUpperCase();
    const row = db.jewelItems.find((r) => r.id === id);
    if (!row || row.status === 'Sold') out.skipped.push(code);
    else if (vipRefs.has(code)) out.existing.push(code);
    else { vipRefs.add(code); out.added.push(code); }
  }
  return out;
}

/** Approve one pending draft in the demo: the piece enters db.items (next pt- id) and the draft closes. Returns the new id or null. */
function approveDemo(id, actor) {
  const d = db.drafts.find((x) => x.id === id && x.status === 'pending');
  if (!d || db.items.some((r) => r.slug === d.slug)) return null;
  const now = Date.now();
  const n = Math.max(0, ...db.items.map((r) => Number(String(r.id).replace(/\D/g, '')) || 0)) + 1;
  const itemId = `pt-${String(n).padStart(3, '0')}`;
  db.items.push({ id: itemId, slug: d.slug, kind: 'watch', status: d.item_status, price_usd: d.price_usd, sort_order: Math.max(0, ...db.items.map((r) => r.sort_order)) + 1,
    created_at: now, updated_at: now, sold_at: null, brand: d.brand, model: d.model, reference: d.reference, movement: d.movement,
    case_size_mm: d.case_size_mm, has_box: d.has_box, has_papers: d.has_papers });
  db.events.push({ item_id: itemId, field: 'created', old_value: null, new_value: d.slug, actor, at: now });
  db.meta.last_change_at = now;
  Object.assign(d, { status: 'approved', decided_by: actor, decided_at: now, item_id: itemId });
  return itemId;
}

function readBody(init) {
  try { return JSON.parse(init.body); } catch { return undefined; }
}

function patchInventory(id, init) {
  const body = readBody(init);
  if (body === undefined) return refuse(400, 'bad_json');
  const p = parsePatch(body, role);
  if (p.err) return refuse(p.err.status, p.err.code, { fields: p.err.fields });
  const row = db.items.find((r) => r.id === id);
  if (!row) return refuse(404, 'not_found');
  const item = toItem(row);
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== item.updatedAt) return refuse(409, 'conflict', { item });

  const changes = diff(item, p.d);
  if (!changes.length) return json({ item: present(row), changed: [], warnings: warningsFor(item) });

  const now = Math.max(Date.now(), item.updatedAt + 1);
  const actor = DEMO_EMAIL[role];
  for (const c of changes) {
    const value = typeof c.new === 'boolean' ? (c.new ? 1 : 0) : c.new;
    db.events.push({ item_id: id, field: c.column, old_value: eventValue(c.old), new_value: eventValue(c.new), actor, at: now });
    row[c.column] = value; // items and watch_specs are one flat row here; same column names as D1
    if (!SPEC_COLUMNS.includes(c.column) && c.column !== 'status' && c.column !== 'price_usd') throw new Error(`unexpected column ${c.column}`);
  }
  const status = changes.find((c) => c.column === 'status');
  if (status) row.sold_at = status.new === 'Sold' ? now : null;
  row.updated_at = now;
  db.meta.last_change_at = now;
  return json({ item: present(row), changed: changes.map((c) => c.field), warnings: warningsFor(toItem(row)) });
}

const presentRecord = (row) => ({
  file: row.file, name: row.export_name, key: row.key, data: row.data, updatedAt: row.updated_at, updatedBy: row.updated_by, warnings: warningsOf(row.data),
});
const findRecord = (file, name, key) => db.content.find((r) => r.file === file && r.export_name === name && r.key === key);

function patchContent(ref, init) {
  const [file, name, key] = ref;
  if (!findCollection(file, name) || !KEY_RE.test(key)) return refuse(404, 'not_found');
  const body = readBody(init);
  if (body === undefined) return refuse(400, 'bad_json');
  const row = findRecord(file, name, key);
  if (!row) return refuse(404, 'not_found');
  const p = parseContentPatch(row.data, body);
  if (p.err) return refuse(p.err.status, p.err.code, { fields: p.err.fields });
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== row.updated_at) return refuse(409, 'conflict', { record: presentRecord(row) });
  const changes = changedFields(row.data, p.d);
  if (!changes.length) return json({ record: presentRecord(row), changed: [] });
  const now = Math.max(Date.now(), row.updated_at + 1);
  const actor = DEMO_EMAIL[role];
  for (const c of changes) db.contentEvents.push({ file, name, key, field: c.field, old: c.old, new: c.new, actor, at: now });
  row.data = { ...row.data, ...p.d };
  row.updated_at = now;
  row.updated_by = actor;
  db.meta.last_change_at = now;
  return json({ record: presentRecord(row), changed: changes.map((c) => c.field) });
}

function route(path, method, init) {
  const GET = method === 'GET' || method === 'HEAD';
  if (path === '/admin/api/me' && GET) {
    return json({ email: DEMO_EMAIL[role], role, roleLabel: ROLE_LABEL[role], tabs: tabsFor(role), dev: false });
  }
  if (!can(role, method, path)) return refuse(403, 'forbidden_role');

  if (path === '/admin/api/summary' && GET) {
    const n = (st) => db.items.filter((r) => r.status === st).length;
    return json({
      now: Date.now(),
      jewelry: { available: db.jewelItems.filter((r) => r.status === 'Available').length, reserved: db.jewelItems.filter((r) => r.status === 'Reserved').length, sold: db.jewelItems.filter((r) => r.status === 'Sold').length, newPieces: [] },
      inventory: { available: n('Available'), reserved: n('Reserved'), sold: n('Sold'), newPieces: [], unpublished: publishState().unpublished },
      // The charts: brands are counted from the demo's own pieces; the weekly sales are INVENTED (the demo keeps no sale history).
      charts: {
        brands: Object.values(db.items.reduce((m, r) => { const k = `${r.brand}|${r.status}`; (m[k] ||= { brand: r.brand, status: r.status, n: 0 }).n += 1; return m; }, {})),
        sold: (() => { const m = dailyCounts([], Date.now()); const mock = [0, 2, 1, 3, 0, 4, 2, 1, 5, 3, 0, 2, 6, 3, 4, 1, 2, 7, 3, 2, 4, 0, 3, 5, 2, 1, 4, 3, 2, 1, 2]; return { ...m, days: m.days.map((_, i) => (i <= m.today ? mock[i % mock.length] : 0)) }; })(),
      },
      ...(can(role, 'GET', '/admin/api/consultas') ? { consultas: { new: 1 } } : {}),
      ...(can(role, 'GET', '/admin/api/leads') ? { appointments: { requested: 2, calendar: [[1, 'view', 'confirmed'], [1, 'sell', 'confirmed'], [2, 'view', 'requested'], [4, 'view', 'confirmed'], [4, 'sell', 'requested'], [4, 'view', 'requested'], [4, 'view', 'confirmed'], [4, 'view', 'confirmed'], [9, 'sell', 'confirmed'], [12, 'view', 'requested']].map(([d, kind, status]) => ({ slotStart: Date.now() + d * 86_400_000, kind, status })) }, purchases: { requested: 0, upcoming: 0, unquoted: 0, next: [] } } : {}),
      ...(can(role, 'GET', '/admin/api/campaigns') ? { campaigns: { total: 1, list: [{ id: 'cmp-demo', title: 'Ejemplo: campaña de temporada', phase: 'live', startsAt: Date.now() - 3 * 86_400_000, endsAt: Date.now() + 5 * 86_400_000 }], latest: { id: 'cmp-demo', title: 'Ejemplo: campaña de temporada', status: 'ready', phase: 'live', startsAt: Date.now() - 86_400_000, endsAt: Date.now() + 4 * 86_400_000 } } } : {}),
      ...(can(role, 'GET', '/admin/api/drafts') ? { drafts: { pending: db.drafts.filter((d) => d.status === 'pending').length } } : {}),
      ...(can(role, 'GET', '/admin/api/jewelry-drafts') ? { jewelryDrafts: { pending: db.jewelDrafts.filter((d) => d.status === 'pending' && d.category !== 'gem').length, gems: db.jewelDrafts.filter((d) => d.status === 'pending' && d.category === 'gem').length } } : {}),
    });
  }
  if (path === '/admin/api/drafts' || path.startsWith('/admin/api/drafts/')) return demoDrafts(path, method, init);
  if (path === '/admin/api/jewelry-drafts' || path.startsWith('/admin/api/jewelry-drafts/')) return demoJewelDrafts(path, method, init);
  if (path === '/admin/api/jewelry' && GET) {
    return json({ items: db.jewelItems.map((r) => withDemoPhoto(toJewel(r))), categories: [] });
  }
  if (path === '/admin/api/inventory' && GET) {
    return json({ items: db.items.map(present), publish: publishState() });
  }
  let m = path.match(/^\/admin\/api\/inventory\/([^/]+)$/);
  if (m) {
    const row = db.items.find((r) => r.id === m[1]);
    if (!row) return refuse(404, 'not_found');
    if (GET) {
      const events = db.events.filter((e) => e.item_id === m[1]).sort((a, b) => b.at - a.at)
        .map((e) => ({ field: e.field, old: e.old_value, new: e.new_value, actor: e.actor, at: e.at }));
      return json({ item: present(row), events });
    }
    if (method === 'PATCH') return patchInventory(m[1], init);
    return refuse(405, 'method_not_allowed');
  }
  if (path === '/admin/api/content' && GET) {
    const collections = COLLECTIONS.map((c) => ({
      file: c.file, name: c.name, kind: c.kind, label: c.label,
      records: db.content.filter((r) => r.file === c.file && r.export_name === c.name).sort((a, b) => a.position - b.position)
        .map((r) => ({ key: r.key, position: r.position, label: recordLabel(r.data, r.key), warnings: warningsOf(r.data).length, updatedAt: r.updated_at })),
    }));
    return json({ collections, publish: publishState() });
  }
  m = path.match(/^\/admin\/api\/content\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (m) {
    const ref = m.slice(1).map(decodeURIComponent);
    if (GET) {
      if (!findCollection(ref[0], ref[1]) || !KEY_RE.test(ref[2])) return refuse(404, 'not_found');
      const row = findRecord(...ref);
      if (!row) return refuse(404, 'not_found');
      const events = db.contentEvents.filter((e) => e.file === ref[0] && e.name === ref[1] && e.key === ref[2]).sort((a, b) => b.at - a.at)
        .map((e) => ({ field: e.field, old: e.old, new: e.new, actor: e.actor, at: e.at }));
      return json({ record: presentRecord(row), events });
    }
    if (method === 'PATCH') return patchContent(ref, init);
    return refuse(405, 'method_not_allowed');
  }
  // The static demo has no database, so the board shows its honest empty state rather than an error.
  if (path === '/admin/api/consultas' && GET) {
    // Example consultations (invented names and numbers): the real list reads consulta_shares.
    const t = Date.now();
    const rows = [
      { id: 3, product: 'quilate', material: 'oro', certainty: 'probable', name: 'Ejemplo: Ana Pérez', contact: '50760001111', lang: 'es', consentAt: t - 7_200_000, consentVersion: 'v1', mailTeam: 'sent', mailClient: 'skipped', sheet: 'failed', status: 'new', createdAt: t - 7_200_000, handledBy: null, handledAt: null },
      { id: 2, product: 'buril', material: 'reloj', certainty: '', name: 'Ejemplo: Beto Gómez', contact: 'beto@example.com', lang: 'en', consentAt: t - 90_000_000, consentVersion: 'v1', mailTeam: 'sent', mailClient: 'skipped', sheet: 'sent', status: 'contacted', createdAt: t - 90_000_000, handledBy: 'demo', handledAt: t - 80_000_000 },
      { id: 1, product: 'quilate', material: 'oro', certainty: 'documentada', name: 'Ejemplo: Carla Ruiz', contact: '50762223333', lang: 'es', consentAt: t - 200_000_000, consentVersion: 'v1', mailTeam: 'sent', mailClient: 'sent', sheet: 'sent', status: 'closed', createdAt: t - 200_000_000, handledBy: 'demo', handledAt: t - 190_000_000 },
    ];
    const counts = { new: 1, contacted: 1, closed: 1, total: 3 };
    return json({ consultas: rows, counts, now: t });
  }
  if (path.startsWith('/admin/api/consultas')) return json({ error: 'demo_readonly', message: 'Esta es una vista previa: aquí no se guardan cambios.' }, 403);
  // Campañas: two invented ones (a draft that can be deleted, a live one that can be archived); saving is not available in the static demo.
  if (path.startsWith('/admin/api/campaigns')) {
    const t = Date.now();
    const mk = (id, slug, status, titleEs, startsAt, endsAt) => ({
      id, slug, status, titleEs, titleEn: titleEs, subtitleEs: '', subtitleEn: '', introEs: ['Ejemplo: texto de introducción.'], introEn: ['Example: intro text.'], termsEs: [], termsEn: [],
      ctaLabelEs: '', ctaLabelEn: '', ctaMessageEs: '', ctaMessageEn: '', heroImage: '', startsAt, endsAt,
      formEnabled: false, formHeadingEs: '', formHeadingEn: '', formButtonEs: '', formButtonEn: '', formThanksEs: '', formThanksEn: '', formAskEmail: false, formAskMessage: false,
      createdAt: t - 86_400_000, updatedAt: t - 3_600_000, updatedBy: 'demo',
    });
    const camps = { 'cmp-002': { c: mk('cmp-002', 'ejemplo-borrador', 'draft', 'Ejemplo: borrador sin publicar', null, null), phase: 'draft', deletable: true, pieces: 0 }, 'cmp-001': { c: mk('cmp-001', 'ejemplo-temporada', 'ready', 'Ejemplo: campaña de temporada', t - 86_400_000, t + 4 * 86_400_000), phase: 'live', deletable: false, pieces: 3 } };
    if (path === '/admin/api/campaigns' && GET) {
      return json({ campaigns: Object.values(camps).map(({ c, phase, pieces }) => ({ id: c.id, slug: c.slug, status: c.status, phase, titleEs: c.titleEs, titleEn: c.titleEn, startsAt: c.startsAt, endsAt: c.endsAt, pieces, updatedAt: c.updatedAt })), publish: publishState() });
    }
    const one = path.match(/^\/admin\/api\/campaigns\/([^/]+)$/);
    if (one && GET && camps[one[1]]) {
      const { c, phase, deletable, pieces } = camps[one[1]];
      const items = db.items.slice(0, pieces).map((r, i) => ({ itemId: r.id, priceUsd: null, wasPriceUsd: null, label: `${r.brand} ${r.model}`, catalogPriceUsd: r.price_usd, status: r.status, onSite: true, position: i }));
      return json({ campaign: c, phase, deletable, items, warnings: [], events: [{ field: 'created', old: null, new: c.slug, actor: 'demo', at: c.createdAt }] });
    }
    return json({ error: 'demo_readonly', message: 'Esta es una vista previa: aquí no se guardan cambios.' }, 403);
  }
  if (path === '/admin/api/leads/appointments' && GET) {
    // Invented people and times: the screen needs a few rows to show the search and the filters.
    const now = Date.now();
    const at = (days, hour) => { const d = new Date(now + days * 86_400_000); d.setUTCHours(hour + 5, 0, 0, 0); return d.getTime(); };
    const row = (id, kind, status, name, whatsapp, piece, days, hour, extra = {}) => ({ id, kind, status, name: `Ejemplo: ${name}`, whatsapp, email: '', piece, message: '', slotStart: at(days, hour), lang: 'es', createdAt: now - id * 3_600_000, consentVersion: 'v1', handledBy: '', invite: null, quote: null, ...extra });
    const appointments = [
      row(1, 'view', 'requested', 'Beto Gómez', '50762223333', 'pt-012', 2, 11),
      row(2, 'sell', 'requested', 'Carla Ruiz', '50764445555', 'Omega Seamaster', 3, 15, { email: 'carla@example.com', message: 'Tengo la caja y los papeles.' }),
      row(3, 'view', 'confirmed', 'Dani Soto', '50766667777', 'pt-031', 1, 10, { handledBy: 'demo' }),
      row(4, 'view', 'done', 'Elena Vega', '50768889999', 'pt-007', -6, 11, { handledBy: 'demo' }),
      row(5, 'sell', 'declined', 'Fabio Núñez', '50761112222', 'Rolex Datejust', -3, 16, { handledBy: 'demo' }),
      row(6, 'view', 'cancelled', 'Gina Ortega', '50763334444', '', -9, 12, { handledBy: 'demo' }),
    ];
    const counts = { requested: 2, confirmed: 1, declined: 1, cancelled: 1, done: 1, total: 6 };
    return json({ appointments, counts, capacity: 2, now });
  }
  // Clientes > Por responder: invented people, the same blocks the real API sends to each role. Saving is not available in the static demo,
  // but "Agregar cliente" still checks its fields with the real validator so the field errors can be seen.
  if (path === '/admin/api/clients/todo' && GET) {
    const t = Date.now();
    const out = { now: t, lists: [] };
    if (can(role, 'GET', '/admin/api/leads')) {
      out.appointments = {
        waiting: 2, items: [
          { id: 1, kind: 'view', name: 'Ejemplo: Beto Gómez', slotStart: t + 2 * 86_400_000, status: 'requested' },
          { id: 2, kind: 'sell', name: 'Ejemplo: Carla Ruiz', slotStart: t + 3 * 86_400_000, status: 'requested' },
        ],
        upcomingCount: 1, upcoming: [{ id: 3, kind: 'view', name: 'Ejemplo: Dani Soto', slotStart: t + 86_400_000, status: 'confirmed' }],
      };
      out.lists.push('appointments');
    }
    if (can(role, 'GET', '/admin/api/consultas')) { out.consultas = { waiting: 1, items: [{ id: 3, name: 'Ejemplo: Ana Pérez', createdAt: t - 7_200_000 }] }; out.lists.push('consultas'); }
    if (can(role, 'GET', '/admin/api/campaigns')) { out.registrations = { waiting: 3, items: [{ id: 1, name: 'Ejemplo: Eli Mora', campaign: 'Ejemplo: campaña de temporada', createdAt: t - 3_600_000 }, { id: 2, name: 'Ejemplo: Fabi León', campaign: 'Ejemplo: campaña de temporada', createdAt: t - 9_000_000 }] }; out.lists.push('registrations'); }
    if (can(role, 'GET', '/admin/api/vip')) { out.vip = { clients: 2 }; out.lists.push('vip'); }
    return json(out);
  }
  if (path === '/admin/api/vip/clients' && method === 'POST') {
    const body = readBody(init) || {};
    const p = parseClient(body, { creating: true });
    if (p.err) return json({ error: 'invalid', message: 'Revise los campos marcados.', fields: p.err.fields }, 400);
    return json({ error: 'demo_readonly', message: 'Esta es una vista previa: aquí no se guardan cambios.' }, 403);
  }
  // VIP: a read-only sample ("Ejemplo:" rows) so the screen shows what the team will use; saving is not available in this static demo.
  if (path === '/admin/api/vip' && GET) {
    const now = Date.now();
    const dayOf = (n) => new Date(now + n * 86_400_000 - 5 * 3_600_000).toISOString().slice(0, 10);
    const piece = (id, brand, model, reference, movement, size, until) => ({
      id, kind: 'piece', titleEs: `Ejemplo: ${brand} ${model}`, titleEn: '', bodyEs: '', bodyEn: '', priceUsd: null, image: '', active: true, sort: id, updatedAt: now, updatedBy: 'demo',
      itemKind: 'watch', brand: `Ejemplo: ${brand}`, model, reference, movement, caseSizeMm: size, hasBox: true, hasPapers: true,
      reservedUntil: Date.parse(`${dayOf(until)}T23:59:59.999-05:00`), reservedUntilDay: dayOf(until),
    });
    return json({
      now,
      invites: [{ id: 1, clientId: 1, label: 'Ejemplo: Ana Pérez', createdBy: 'demo', createdAt: now - 3 * 86_400_000, expiresAt: now + 27 * 86_400_000, revokedAt: null, revokedBy: null, lastSeenAt: now - 86_400_000, uses: 2, state: 'active' }],
      entries: [piece(1, 'Rolex', 'Submariner', '124060', 'Automatic', 41, 9), piece(2, 'Tudor', 'Black Bay 58', '79030N', 'Automatic', 39, 3)],
      clients: [
        { id: 1, name: 'Ejemplo: Ana Pérez', whatsapp: '50760001111', interests: ['watch', 'jewelry'], notes: 'Prefiere acero. Nota interna de ejemplo.', consentNote: 'Lo pidió en el local', consentOn: dayOf(-12), createdBy: 'demo', createdAt: now, updatedBy: 'demo', updatedAt: now,
          purchases: [{ id: 2, description: 'Ejemplo: Cartier Tank', boughtOn: '2026-05-02', notes: '', createdBy: 'demo', createdAt: now }, { id: 1, description: 'Ejemplo: Omega Speedmaster', boughtOn: '2025-12-24', notes: '', createdBy: 'demo', createdAt: now }],
          invites: [{ id: 1, state: 'active', createdAt: now - 3 * 86_400_000, expiresAt: now + 27 * 86_400_000, uses: 2, lastSeenAt: now - 86_400_000 }] },
        { id: 2, name: 'Ejemplo: Beto Gómez', whatsapp: '50762223333', interests: ['watch'], notes: '', consentNote: 'Por WhatsApp', consentOn: dayOf(-3), createdBy: 'demo', createdAt: now, updatedBy: 'demo', updatedAt: now, purchases: [], invites: [] },
        { id: 3, name: 'Ejemplo: Carla Ruiz', whatsapp: '50764445555', interests: ['jewelry', 'gem'], notes: 'Busca un anillo con esmeralda.', consentNote: 'Formulario del sitio', consentOn: dayOf(-20), createdBy: 'demo', createdAt: now, updatedBy: 'demo', updatedAt: now, purchases: [], invites: [] },
        { id: 4, name: 'Ejemplo: Dani Soto', whatsapp: '50766667777', interests: ['watch'], notes: '', consentNote: 'En el local', consentOn: dayOf(-40), createdBy: 'demo', createdAt: now, updatedBy: 'demo', updatedAt: now, purchases: [{ id: 3, description: 'Ejemplo: Tudor Black Bay', boughtOn: '2026-03-14', notes: '', createdBy: 'demo', createdAt: now }], invites: [{ id: 2, state: 'expired', createdAt: now - 60 * 86_400_000, expiresAt: now - 30 * 86_400_000, uses: 1, lastSeenAt: now - 45 * 86_400_000 }] },
      ],
    });
  }
  if (path === '/admin/api/vip/from-jewelry' && can(role, 'GET', '/admin/api/vip')) {
    if (method !== 'POST') return json({ refs: [...vipRefs] });
    const body = readBody(init) || {};
    const ids = body.all === true ? db.jewelItems.map((r) => r.id) : Array.isArray(body.ids) ? body.ids : [];
    return json(copyToVipDemo(ids));
  }
  if (path.startsWith('/admin/api/vip/')) return json({ error: 'demo_readonly', message: 'Esta es una vista previa: aquí no se guardan cambios.' }, 403);
  if (path === '/admin/api/publish/preview' && GET) return json({ ...publishState(), preview: publishPreview(db.items, db.meta.published_state, db.meta.last_published_at) });
  if (path === '/admin/api/publish' && GET) return json(publishState());
  if (path === '/admin/api/publish' && method === 'POST') {
    // Simulated: the real button asks GitHub to run publish-inventory.yml. Here the "site" is the snapshot in memory.
    const now = Date.now();
    const snap = {};
    for (const r of db.items) {
      const item = toItem(r);
      if (!warningsFor(item).length) snap[item.slug] = { s: item.status, p: item.priceUsd, b: item.hasBox, a: item.hasPapers };
    }
    db.meta.published_state = snap;
    db.meta.last_published_at = Math.max(now, db.meta.last_change_at);
    return json({ ok: true, at: now }, 202);
  }
  return refuse(404, 'not_found');
}

/** Replace window.fetch for /admin/api/* only; everything else keeps the browser's own fetch. */
export function installDemo(data) {
  seed = data;
  resetDemo();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (!url.pathname.startsWith('/admin/api/')) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, 60)); // a little latency so saves feel like saves
    try {
      return route(url.pathname, (init.method || 'GET').toUpperCase(), { ...init, dry: url.searchParams.get('dry') === '1', kind: url.searchParams.get('kind') });
    } catch (err) {
      console.error(err);
      return refuse(500, 'internal_error');
    }
  };
}
