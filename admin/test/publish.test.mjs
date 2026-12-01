import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { dispatchPublish, publishPreview, publishState, THROTTLE_MS } from '../src/lib/publish.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const TOKEN = 'github_pat_SECRET_VALUE_123';
const env = { GITHUB_DISPATCH_TOKEN: TOKEN };

function recorder(status = 204) {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(status === 204 ? null : 'denied: ' + TOKEN, { status }); };
  return { calls, fetchImpl };
}

test('publishState: unpublished when something changed after the last recorded publish', async () => {
  const db = memoryDb();
  assert.deepEqual(await publishState(db, {}), { configured: false, lastChangeAt: null, lastPublishedAt: null, lastDispatchAt: null, unpublished: false });
  db.raw.exec(`INSERT INTO meta (key, value) VALUES ('last_change_at', '200')`);
  assert.equal((await publishState(db, env)).unpublished, true);   // never published
  db.raw.exec(`INSERT INTO meta (key, value) VALUES ('last_published_at', '100')`);
  assert.equal((await publishState(db, env)).unpublished, true);   // change is newer
  db.raw.exec(`UPDATE meta SET value = '200' WHERE key = 'last_published_at'`);
  const s = await publishState(db, env);
  assert.deepEqual([s.unpublished, s.configured], [false, true]); // equal = published
});

test('dispatch: no token is 503 and nothing is sent', async () => {
  const db = memoryDb();
  const r = recorder();
  for (const e of [{}, { GITHUB_DISPATCH_TOKEN: '   ' }]) {
    assert.deepEqual(await dispatchPublish(db, e, { fetchImpl: r.fetchImpl }), { ok: false, status: 503, code: 'publish_not_configured' });
  }
  assert.equal(r.calls.length, 0);
});

test('dispatch: posts to the workflow endpoint with the token, ref main, and records the time', async () => {
  const db = memoryDb();
  const r = recorder();
  const out = await dispatchPublish(db, env, { now: T0, fetchImpl: r.fetchImpl });
  assert.deepEqual(out, { ok: true, at: T0 });
  assert.equal(r.calls.length, 1);
  const { url, init } = r.calls[0];
  assert.equal(url, 'https://api.github.com/repos/dr-p1n/panama_treasures/actions/workflows/publish-inventory.yml/dispatches');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.ok(init.headers['User-Agent']);
  assert.deepEqual(JSON.parse(init.body), { ref: 'main' });
  assert.equal((await publishState(db, env)).lastDispatchAt, T0);
});

test('dispatch: a second request inside a minute is 429 and sends nothing; after a minute it goes', async () => {
  const db = memoryDb();
  const r = recorder();
  await dispatchPublish(db, env, { now: T0, fetchImpl: r.fetchImpl });
  const again = await dispatchPublish(db, env, { now: T0 + 5_000, fetchImpl: r.fetchImpl });
  assert.deepEqual([again.ok, again.status, again.code], [false, 429, 'publish_throttled']);
  assert.equal(r.calls.length, 1);
  assert.equal((await dispatchPublish(db, env, { now: T0 + THROTTLE_MS, fetchImpl: r.fetchImpl })).ok, true);
  assert.equal(r.calls.length, 2);
});

test('dispatch: GitHub refusing (401, 404, 422) is 502, is not throttled, and never leaks the token', async () => {
  const quiet = console.error; const logged = []; console.error = (m) => logged.push(String(m));
  try {
    for (const status of [401, 403, 404, 422]) {
      const db = memoryDb();
      const r = recorder(status);
      const out = await dispatchPublish(db, env, { now: T0, fetchImpl: r.fetchImpl });
      assert.deepEqual([out.ok, out.status, out.code, out.githubStatus], [false, 502, 'github_rejected', status]);
      assert.equal((await publishState(db, env)).lastDispatchAt, null); // a failed try can be retried at once
    }
    assert.ok(logged.length >= 4);
    assert.ok(logged.every((l) => !l.includes(TOKEN) && !l.includes('denied')));
  } finally { console.error = quiet; }
});

test('dispatch: a network failure is 502 github_unreachable', async () => {
  const quiet = console.error; console.error = () => {};
  try {
    const out = await dispatchPublish(memoryDb(), env, { fetchImpl: async () => { throw new Error('dns'); } });
    assert.deepEqual([out.ok, out.status, out.code], [false, 502, 'github_unreachable']);
  } finally { console.error = quiet; }
});

test('dispatch: repo, workflow and api base are configurable but validated', async () => {
  const r = recorder();
  await dispatchPublish(memoryDb(), { ...env, GITHUB_REPO: 'acme/site', GITHUB_WORKFLOW: 'ship.yml', GITHUB_API_BASE: 'http://127.0.0.1:9/', GITHUB_REF: 'release' }, { fetchImpl: r.fetchImpl });
  assert.equal(r.calls[0].url, 'http://127.0.0.1:9/repos/acme/site/actions/workflows/ship.yml/dispatches');
  assert.equal(JSON.parse(r.calls[0].init.body).ref, 'release');
  for (const bad of [{ GITHUB_REPO: 'a/b/../c' }, { GITHUB_REPO: 'nope' }, { GITHUB_WORKFLOW: '../x.yml' }, { GITHUB_WORKFLOW: 'x.sh' }]) {
    const none = recorder();
    const out = await dispatchPublish(memoryDb(), { ...env, ...bad }, { fetchImpl: none.fetchImpl });
    assert.equal(out.status, 503, JSON.stringify(bad));
    assert.equal(none.calls.length, 0);
  }
});

// ── through the Worker ──
const call = (db, email, path, init = {}, extra = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, ...extra },
);

test('POST /admin/api/publish: not configured is a Spanish 503; configured returns 202; a second tap is 429', async () => {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales')`);
  const none = await call(db, 'sales@x.com', '/admin/api/publish', { method: 'POST' });
  assert.equal(none.status, 503);
  assert.match((await none.json()).message, /Publicar todavía no está configurado/);

  const real = globalThis.fetch; const r = recorder(); globalThis.fetch = r.fetchImpl;
  try {
    const ok = await call(db, 'sales@x.com', '/admin/api/publish', { method: 'POST' }, env);
    assert.equal(ok.status, 202);
    assert.equal(r.calls.length, 1);
    const twice = await call(db, 'sales@x.com', '/admin/api/publish', { method: 'POST' }, env);
    assert.equal(twice.status, 429);
    assert.match((await twice.json()).message, /Espere un minuto/);
  } finally { globalThis.fetch = real; }
});

test('GET /admin/api/publish reports the banner state; the token itself is never in any response', async () => {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('boss@x.com','owner')`);
  const res = await call(db, 'boss@x.com', '/admin/api/publish', {}, env);
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!text.includes(TOKEN));
  assert.deepEqual([JSON.parse(text).unpublished, JSON.parse(text).configured], [true, true]);
});

test('publishing needs the CSRF header like any write', async () => {
  const db = memoryDb();
  const res = await worker.fetch(new Request('http://localhost:8788/admin/api/publish', { method: 'POST', headers: { 'X-Dev-Email': 'owner@localhost' } }), { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, ...env });
  assert.equal(res.status, 403);
});
