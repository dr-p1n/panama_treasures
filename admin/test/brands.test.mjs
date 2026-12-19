// Nombres de marcas: how the site spells each brand. The list never decides WHICH brands are sold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { brandKey, parseBrandName } from '../src/lib/brands.js';
import { allowedRoles } from '../src/lib/roles.js';
import { memoryDb } from './helpers.mjs';

function fixture() {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const put = (email, body) => call(email, '/admin/api/brands', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { db, call, put };
}

test('brandKey: spaces collapsed and UPPER CASE, the way the importer reads a brand', () => {
  assert.equal(brandKey('  Vacheron   constantin '), 'VACHERON CONSTANTIN');
  assert.equal(brandKey('tag heuer'), 'TAG HEUER');
  assert.equal(brandKey(null), '');
});

test('parseBrandName: both fields required, plain brand-name characters only', () => {
  assert.deepEqual(parseBrandName({ name: 'jaeger  lecoultre', display: ' Jaeger-LeCoultre ' }), { key: 'JAEGER LECOULTRE', display: 'Jaeger-LeCoultre' });
  assert.deepEqual(parseBrandName({ name: 'A. Lange & Söhne', display: 'A. Lange & Söhne' }).key, 'A. LANGE & SÖHNE');
  assert.deepEqual(parseBrandName({}).err.fields, { name: 'required', display: 'required' });
  assert.equal(parseBrandName({ name: '<b>x</b>', display: 'Ok' }).err.fields.name, 'invalid');
  assert.equal(parseBrandName({ name: 'Ok', display: 'x'.repeat(61) }).err.fields.display, 'invalid');
  assert.equal(parseBrandName({ name: '-Ok', display: 'Ok' }).err.fields.name, 'invalid');
});

test('roles: owner and editor manage the names; sales never; unknown methods are not a way around it', () => {
  assert.deepEqual(allowedRoles('PUT', '/admin/api/brands'), ['owner', 'editor']);
  assert.deepEqual(allowedRoles('DELETE', '/admin/api/brands'), ['owner', 'editor']);
});

test('the migration seeds the importer\'s own map, and the committed export matches: drift fails here', () => {
  const py = readFileSync(new URL('../../scripts/import-catalog-csv.py', import.meta.url), 'utf8');
  const block = py.match(/BRAND_DISPLAY = \{([^}]*)\}/)[1];
  const builtIn = Object.fromEntries([...block.matchAll(/'([^']+)':\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
  const { db } = fixture();
  const seeded = Object.fromEntries(db.raw.prepare(`SELECT key, display FROM brand_names WHERE updated_by = 'seed'`).all().map((r) => [r.key, r.display]));
  assert.deepEqual(seeded, builtIn);
  assert.deepEqual(JSON.parse(readFileSync(new URL('../../scripts/_brand-names.json', import.meta.url), 'utf8')), builtIn);
});

test('GET lists the names with the built-in ones first marked as not custom', async () => {
  const { call } = fixture();
  const { brands } = await (await call('ed@x.com', '/admin/api/brands')).json();
  assert.equal(brands.length, 30);
  assert.deepEqual(brands.find((b) => b.key === 'TAG HEUER'), { key: 'TAG HEUER', display: 'TAG Heuer', updatedAt: 0, updatedBy: 'seed', custom: false });
  assert.equal((await call('sales@x.com', '/admin/api/brands')).status, 403);
});

test('PUT adds a brand typed any way, changes an existing one, and marks the catalog changed for the next Publicar', async () => {
  const { db, call, put } = fixture();
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM meta WHERE key = 'last_change_at'`).get().n, 0);
  const add = await put('ed@x.com', { name: 'jaeger  lecoultre', display: 'Jaeger-LeCoultre' });
  assert.equal(add.status, 200);
  const b = (await add.json()).brand;
  assert.deepEqual([b.key, b.display, b.updatedBy, b.custom], ['JAEGER LECOULTRE', 'Jaeger-LeCoultre', 'ed@x.com', true]);
  assert.ok(Number(db.raw.prepare(`SELECT value FROM meta WHERE key = 'last_change_at'`).get().value) > 0);
  const change = await put('ow@x.com', { name: 'Tag Heuer', display: 'TAG Heuer Carrera' });
  assert.equal((await change.json()).brand.key, 'TAG HEUER');
  const { brands } = await (await call('ow@x.com', '/admin/api/brands')).json();
  assert.equal(brands.length, 31, 'one added, one changed in place');
  assert.equal(brands.find((x) => x.key === 'TAG HEUER').display, 'TAG Heuer Carrera');
});

test('PUT: bad input is a 400 with the fields, sales is refused, nothing is written', async () => {
  const { db, put } = fixture();
  const bad = await put('ed@x.com', { name: 'Ok' });
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).fields, { display: 'required' });
  assert.equal((await put('sales@x.com', { name: 'Breguet', display: 'Breguet' })).status, 403);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM brand_names`).get().n, 30);
});

test('DELETE removes an entry (the brand then imports in title case); an unknown one is a 404', async () => {
  const { db, call, put } = fixture();
  await put('ow@x.com', { name: 'Breguet', display: 'Breguet' });
  const del = await call('ed@x.com', '/admin/api/brands?key=breguet', { method: 'DELETE' });
  assert.equal(del.status, 200);
  assert.deepEqual(await del.json(), { deleted: 'BREGUET' });
  assert.equal((await call('ed@x.com', '/admin/api/brands?key=breguet', { method: 'DELETE' })).status, 404);
  assert.equal((await call('ed@x.com', '/admin/api/brands', { method: 'DELETE' })).status, 400);
  assert.equal((await call('sales@x.com', '/admin/api/brands?key=ROLEX', { method: 'DELETE' })).status, 403);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM brand_names`).get().n, 30);
});

test('a brand that is not in the list is still a normal piece: no warning, nothing to register first', async () => {
  const { call } = fixture();
  const res = await call('ow@x.com', '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brand: 'Breguet', model: 'Classique', reference: '5177', priceUsd: 18000, movement: 'Automatic', caseSizeMm: '38' }) });
  assert.equal(res.status, 201);
  assert.deepEqual((await res.json()).warnings.filter((w) => w.startsWith('off_site:') && w !== 'off_site:no_photo'), []);
});
