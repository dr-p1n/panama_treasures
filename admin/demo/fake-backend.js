// Demo backend: the real admin UI talks to this instead of the Worker. Nothing leaves the browser.
// It reuses the Worker's own rules (roles, patch validation, diff, on-site badges, copy lint) so the demo
// refuses and warns exactly like the real panel; only storage (an in-memory object instead of D1) and
// Publicar (simulated) are different. Spanish messages come from the Worker's messages.js.
import { can, tabsFor, ROLE_LABEL } from '../src/lib/roles.js';
import { messageFor } from '../src/lib/messages.js';
import { diff, eventValue, onSite, parsePatch, toItem, warningsFor } from '../src/lib/inventory.js';
import { KEY_RE, changedFields, findCollection, COLLECTIONS, parseContentPatch, recordLabel, warningsOf } from '../src/lib/content.js';

const DEMO_EMAIL = { owner: 'propietario@ejemplo.com', editor: 'editor@ejemplo.com', sales: 'ventas@ejemplo.com' };
const SPEC_COLUMNS = ['brand', 'model', 'reference', 'movement', 'case_size_mm', 'has_box', 'has_papers'];

let seed = null;
let db = null;
let role = 'owner';

const clone = (v) => JSON.parse(JSON.stringify(v));

export function resetDemo() {
  const now = Date.now();
  const published = {};
  for (const r of seed.items) published[r.slug] = { s: r.status, p: r.price_usd, b: Boolean(r.has_box), a: Boolean(r.has_papers) };
  const base = now - 2 * 24 * 3600 * 1000; // "the last publish was two days ago"
  db = {
    items: seed.items.map((r) => ({ ...r, updated_at: base - 1000 })),
    events: [],
    content: seed.content.map((r) => ({ ...r, data: clone(r.data), updated_at: base - 1000, updated_by: 'seed' })),
    contentEvents: [],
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
  return { ...item, onSite: onSite(item, db.meta.published_state, db.meta.last_published_at) };
};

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
      inventory: { available: n('Available'), reserved: n('Reserved'), sold: n('Sold'), newPieces: [], unpublished: false },
      visits: { connected: false }, prospects: { connected: false },
      ...(can(role, 'GET', '/admin/api/leads') ? { purchases: { requested: 0, upcoming: 0, unquoted: 0, next: [] } } : {}),
      ...(can(role, 'GET', '/admin/api/campaigns') ? { campaigns: { total: 0, latest: null } } : {}),
    });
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
  if (path === '/admin/api/leads/appointments' && GET) {
    return json({ appointments: [], counts: { requested: 0, confirmed: 0, declined: 0, cancelled: 0, done: 0, total: 0 }, capacity: 2, now: Date.now() });
  }
  if (path === '/admin/api/vip' && GET) return json({ invites: [], entries: [], now: Date.now() });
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
      return route(url.pathname, (init.method || 'GET').toUpperCase(), init);
    } catch (err) {
      console.error(err);
      return refuse(500, 'internal_error');
    }
  };
}
