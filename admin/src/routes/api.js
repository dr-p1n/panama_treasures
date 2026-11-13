// The admin JSON API. Authentication, host, role and CSRF are decided in index.js before anything here runs.
import {
  applyChanges, applyContentChange, getContentRow, getMeta, getWatchRow, listContentEvents, listContentRows, listEvents, listWatchRows,
} from '../lib/admin-db.js';
import { COLLECTIONS, KEY_RE, changedFields, findCollection, parseContentPatch, recordLabel, warningsOf } from '../lib/content.js';
import { diff, eventValue, onSite, parsePatch, toItem, warningsFor } from '../lib/inventory.js';
import { dispatchPublish, publishState } from '../lib/publish.js';
import { ROLE_LABEL, tabsFor } from '../lib/roles.js';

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

async function publishNow(request, env, user) {
  const r = await dispatchPublish(env.DB, env);
  if (!r.ok) return fail(r.status, r.code, r.githubStatus ? { githubStatus: r.githubStatus } : {});
  console.log(JSON.stringify({ msg: 'publish.dispatched', by: user.email }));
  return json({ ok: true, at: r.at }, 202);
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

  if (path === '/admin/api/inventory' && GET) return listInventory(request, env);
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
  if (path === '/admin/api/publish' && GET) return json(await publishState(env.DB, env));
  if (path === '/admin/api/publish' && method === 'POST') return publishNow(request, env, user);
  return fail(404, 'not_found');
}
