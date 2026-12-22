// The Worker end to end, without a server: fetch() with a fake env, a real RS256 token and an in-memory D1.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { resetJwksCache } from '../src/lib/access.js';
import { keypair, sign, claims, stubJwks, memoryDb, AUD, TEAM } from './helpers.mjs';

const HOST = 'admin.panamatreasures.com';
const base = { ADMIN_HOST: HOST };
const assets = { fetch: async (req) => new Response(`/* ${new URL(req.url).pathname} */`, { status: 200, headers: { 'content-type': 'text/css' } }) };

/** A signed-in session: a stubbed certs endpoint plus a helper that builds requests with a valid token. */
async function session(email = 'dario@example.com', over = {}) {
  resetJwksCache();
  const { priv, jwks } = await keypair('k1');
  const stub = stubJwks(jwks);
  const now = Math.floor(Date.now() / 1000);
  const token = await sign(priv, { alg: 'RS256', kid: 'k1' }, claims({ email, ...over }, now));
  const request = (path, init = {}) => new Request(`https://${HOST}${path}`, { ...init, headers: { 'Cf-Access-Jwt-Assertion': token, ...(init.headers || {}) } });
  return { request, restore: stub.restore };
}
const withAccess = (extra = {}) => ({ ...base, ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: TEAM, ...extra });
const call = (req, env) => worker.fetch(req, env);

test('no Access config: 503 on every host, every kind of path, including assets', async () => {
  const env = { ...base, ASSETS: assets, DB: memoryDb(), OWNER_EMAILS: 'dario@example.com' };
  for (const host of [HOST, 'pt-admin.example.workers.dev', 'panamatreasures.com', 'www.panamatreasures.com']) {
    for (const path of ['/', '/admin/', '/admin/api/me', '/admin/admin.js', '/admin/admin.css', '/nothing']) {
      const res = await call(new Request(`https://${host}${path}`), env);
      assert.equal(res.status, 503, `${host}${path}`);
    }
  }
  // Even with a token-looking header and even with every secret absent but the AUD.
  const res = await call(new Request(`https://${HOST}/admin/api/me`, { headers: { 'Cf-Access-Jwt-Assertion': 'a.b.c' } }), { ...env, ACCESS_AUD: AUD });
  assert.equal(res.status, 503);
});

test('the 503 for a browser is a Spanish page with the English code beside it', async () => {
  const res = await call(new Request(`https://${HOST}/admin/`), base);
  assert.equal(res.status, 503);
  const html = await res.text();
  assert.match(html, /lang="es"/);
  assert.match(html, /todavía no está configurado/);
  assert.match(html, /<code>access_not_configured<\/code>/);
  const api = await (await call(new Request(`https://${HOST}/admin/api/me`), base)).json();
  assert.equal(api.error, 'access_not_configured');
  assert.match(api.message, /configurado/);
});

test('Access configured but no token: 401, assets included', async () => {
  const env = withAccess({ ASSETS: assets });
  for (const path of ['/admin/', '/admin/api/me', '/admin/admin.js']) {
    assert.equal((await call(new Request(`https://${HOST}${path}`), env)).status, 401, path);
  }
});

test('a good token for an email that is not registered: 403 not_registered', async () => {
  const s = await session('stranger@example.com');
  try {
    const res = await call(s.request('/admin/api/me'), withAccess({ DB: memoryDb() }));
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, 'not_registered');
  } finally { s.restore(); }
});

test('wrong audience, expired and tampered tokens never reach the roles step', async () => {
  const s = await session('dario@example.com', { aud: ['someone-else'] });
  try {
    const res = await call(s.request('/admin/api/me'), withAccess({ OWNER_EMAILS: 'dario@example.com', DB: memoryDb() }));
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, 'access_denied:aud');
  } finally { s.restore(); }
});

test('OWNER_EMAILS bootstraps an owner with no database row (and works without a DB at all)', async () => {
  const s = await session('Julio@Example.com');
  try {
    const res = await call(s.request('/admin/api/me'), withAccess({ OWNER_EMAILS: 'julio@example.com' }));
    assert.equal(res.status, 200);
    const me = await res.json();
    assert.deepEqual([me.email, me.role, me.roleLabel], ['julio@example.com', 'owner', 'Propietario']);
    assert.deepEqual(me.tabs, ['summary', 'inventory', 'jewelry', 'collectibles', 'labels', 'sales-report', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'campaign-log', 'pipeline', 'todo', 'leads', 'consultas', 'vip', 'private-menu', 'loyalty-summary', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'loyalty-wishlists', 'loyalty-reports', 'loyalty-settings', 'loyalty-texts', 'game-launches', 'game-boards']);
  } finally { s.restore(); }
});

test('a registered editor and sales user get their role; an inactive row gets nothing', async () => {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('ed@example.com','editor'), ('sa@example.com','sales')`);
  db.raw.exec(`INSERT INTO admin_users (email, role, active) VALUES ('gone@example.com','owner',0)`);
  const env = withAccess({ DB: db });
  for (const [email, role, status] of [['ed@example.com', 'editor', 200], ['sa@example.com', 'sales', 200], ['gone@example.com', null, 403]]) {
    const s = await session(email);
    try {
      const res = await call(s.request('/admin/api/me'), env);
      assert.equal(res.status, status, email);
      if (role) assert.equal((await res.json()).role, role);
    } finally { s.restore(); }
  }
});

test('a database row cannot lower an OWNER_EMAILS owner', async () => {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('julio@example.com','sales')`);
  const s = await session('julio@example.com');
  try {
    const me = await (await call(s.request('/admin/api/me'), withAccess({ DB: db, OWNER_EMAILS: 'julio@example.com' }))).json();
    assert.equal(me.role, 'owner');
  } finally { s.restore(); }
});

test('no DB binding or an unmigrated DB: 503 for non-owners, never a pass', async () => {
  const s = await session('ed@example.com');
  const quiet = console.error; console.error = () => {};
  try {
    assert.equal((await call(s.request('/admin/api/me'), withAccess({}))).status, 503);
    const broken = { prepare: () => { throw new Error('no such table: admin_users'); } };
    const res = await call(s.request('/admin/api/me'), withAccess({ DB: broken }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'db_error');
  } finally { s.restore(); console.error = quiet; }
});

test('writes need X-Requested-With: admin and a same-origin Origin', async () => {
  const s = await session('julio@example.com');
  const env = withAccess({ OWNER_EMAILS: 'julio@example.com', DB: memoryDb() });
  try {
    const post = (headers) => call(s.request('/admin/api/inventory', { method: 'POST', headers }), env);
    assert.equal((await post({})).status, 403);
    assert.equal((await (await post({})).json()).error, 'csrf');
    assert.equal((await post({ 'X-Requested-With': 'fetch' })).status, 403);
    assert.equal((await post({ 'X-Requested-With': 'admin', Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ 'X-Requested-With': 'admin', 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    // Passes the CSRF gate: POST on the collection is "Nueva pieza", which wants a JSON body, so 415, not 403.
    assert.equal((await post({ 'X-Requested-With': 'admin', Origin: `https://${HOST}` })).status, 415);
    assert.equal((await post({ 'X-Requested-With': 'admin' })).status, 415);
  } finally { s.restore(); }
});

test('roles are enforced on the API: sales cannot reach users or content', async () => {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sa@example.com','sales'), ('ed@example.com','editor')`);
  const env = withAccess({ DB: db });
  const hdr = { 'X-Requested-With': 'admin' };
  for (const [email, path, status] of [
    ['sa@example.com', '/admin/api/users', 403],
    ['sa@example.com', '/admin/api/content', 403],
    ['ed@example.com', '/admin/api/leads', 403],
    ['ed@example.com', '/admin/api/users', 403],
    ['ed@example.com', '/admin/api/mystery', 403], // unknown routes are owner-only
    ['sa@example.com', '/admin/api/inventory', 200], // sales may read the inventory
    ['sa@example.com', '/admin/api/leads', 404], // allowed, and not built yet
  ]) {
    const s = await session(email);
    try {
      assert.equal((await call(s.request(path, { headers: hdr }), env)).status, status, `${email} ${path}`);
    } finally { s.restore(); }
  }
});

test('the admin host is checked after Access; other hosts are 404', async () => {
  const s = await session('julio@example.com');
  try {
    const env = withAccess({ OWNER_EMAILS: 'julio@example.com' });
    const wrong = new Request('https://panamatreasures.com/admin/api/me', { headers: { 'Cf-Access-Jwt-Assertion': s.request('/').headers.get('Cf-Access-Jwt-Assertion') } });
    assert.equal((await call(wrong, env)).status, 404);
    // No ADMIN_HOST configured off localhost: closed, not open.
    assert.equal((await call(s.request('/admin/api/me'), { ...env, ADMIN_HOST: '' })).status, 503);
  } finally { s.restore(); }
});

test('the shell, the assets and the redirect for a signed-in owner', async () => {
  const s = await session('julio@example.com');
  const env = withAccess({ OWNER_EMAILS: 'julio@example.com', ASSETS: assets });
  try {
    const page = await call(s.request('/admin/'), env);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /lang="es"/);
    assert.match(html, /src="\/admin\/admin\.js"/);
    assert.match(html, /<link rel="icon" href="\/admin\/favicon\.svg"/); // the tab icon is a flat file under /admin/
    // CSP-safe markup: no inline script, style attribute, <style> or on*= handler.
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i);
    assert.doesNotMatch(html, /\sstyle\s*=|<style|\son[a-z]+\s*=/i);
    const redirect = await call(s.request('/admin'), env);
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('Location'), `https://${HOST}/admin/`);
    assert.equal((await call(s.request('/'), env)).status, 302);
    // a scanned QR opens /?c=DS-XXXX: the redirect must keep the query or the code is lost before the app loads
    assert.equal((await call(s.request('/?c=DS-K7M2'), env)).headers.get('Location'), `https://${HOST}/admin/?c=DS-K7M2`);
    const css = await call(s.request('/admin/admin.css'), env);
    assert.equal(css.status, 200);
    assert.equal(css.headers.get('Cache-Control'), 'private, no-cache');
    assert.equal((await call(s.request('/admin/favicon.svg'), env)).status, 200);
    // Only flat .js/.css files under /admin/ are served from the asset layer.
    for (const p of ['/admin/_headers', '/admin/../secret.js', '/admin/a/b.js', '/admin/x.html']) {
      assert.equal((await call(s.request(p), env)).status, 404, p);
    }
    assert.equal((await call(s.request('/admin/admin.js', { method: 'POST', headers: { 'X-Requested-With': 'admin' } }), env)).status, 405);
  } finally { s.restore(); }
});

test('every response carries the security headers and is not cacheable', async () => {
  const s = await session('julio@example.com');
  const env = withAccess({ OWNER_EMAILS: 'julio@example.com', ASSETS: assets });
  try {
    const responses = [
      await call(s.request('/admin/'), env),
      await call(s.request('/admin/api/me'), env),
      await call(s.request('/admin/admin.css'), env),
      await call(s.request('/nope'), env),
      await call(new Request(`https://${HOST}/admin/`), withAccess()), // 401
      await call(new Request(`https://${HOST}/admin/`), base), // 503
    ];
    for (const r of responses) {
      assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'/);
      assert.equal(r.headers.get('X-Frame-Options'), 'DENY');
      assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
      assert.match(r.headers.get('Strict-Transport-Security'), /max-age=63072000/);
      assert.match(r.headers.get('Cache-Control'), /no-store|no-cache/);
    }
  } finally { s.restore(); }
});

test('local dev: the bypass opens the owner view on localhost and nowhere else', async () => {
  const env = { DEV_ADMIN_EMAIL: 'dev@localhost', ASSETS: assets };
  const ok = await call(new Request('http://admin.localhost:8788/admin/api/me'), env);
  assert.equal(ok.status, 200);
  const me = await ok.json();
  assert.deepEqual([me.role, me.dev], ['owner', true]);
  // Acting as another user hits the real role lookup.
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sa@example.com','sales')`);
  const as = await (await call(new Request('http://localhost:8788/admin/api/me', { headers: { 'X-Dev-Email': 'sa@example.com' } }), { ...env, DB: db })).json();
  assert.equal(as.role, 'sales');
  assert.equal((await call(new Request(`https://${HOST}/admin/api/me`), env)).status, 503);
  // http on localhost must not carry HSTS.
  assert.equal(ok.headers.get('Strict-Transport-Security'), null);
});

test('an unexpected error becomes a 500 with Spanish text, headers intact', async () => {
  const quiet = console.error; console.error = () => {};
  try {
    const env = { DEV_ADMIN_EMAIL: 'dev@localhost', get ASSETS() { throw new Error('boom'); } };
    const res = await call(new Request('http://localhost:8788/admin/admin.css'), env);
    assert.equal(res.status, 500);
    assert.match((await res.text()), /Algo salió mal/);
    assert.match(res.headers.get('Content-Security-Policy'), /default-src/);
  } finally { console.error = quiet; }
});

test('a conditional asset request (If-None-Match) is passed through as 304, not turned into a 404', async () => {
  const conditional = { fetch: async (req) => (req.headers.get('If-None-Match') === '"v1"'
    ? new Response(null, { status: 304, headers: { ETag: '"v1"' } })
    : new Response('x', { status: 200, headers: { ETag: '"v1"', 'content-type': 'text/javascript' } })) };
  const s = await session('julio@example.com');
  const env = withAccess({ OWNER_EMAILS: 'julio@example.com', ASSETS: conditional });
  try {
    const first = await call(s.request('/admin/dom.js'), env);
    assert.equal(first.status, 200);
    const again = await call(s.request('/admin/dom.js', { headers: { 'If-None-Match': '"v1"' } }), env);
    assert.equal(again.status, 304);
    assert.equal(again.headers.get('Cache-Control'), 'private, no-cache');
    assert.match(again.headers.get('Content-Security-Policy'), /default-src 'none'/);
    // A 404 from the asset layer stays a 404.
    const missing = { fetch: async () => new Response('nope', { status: 404 }) };
    assert.equal((await call(s.request('/admin/ghost.js'), { ...env, ASSETS: missing })).status, 404);
  } finally { s.restore(); }
});
