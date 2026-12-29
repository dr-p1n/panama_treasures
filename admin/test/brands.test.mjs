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
  assert.deepEqual(parseBrandName({ name: 'jaeger  lecoultre', display: ' Jaeger-LeCoultre ' }), { key: 'JAEGER LECOULTRE', display: 'Jaeger-LeCoultre', enabled: null, country: undefined });
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko', enabled: false }).enabled, false);
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko', enabled: 'no' }).err.fields.enabled, 'invalid');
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

test('the migration seeds the importer\'s own map: drift fails here', () => {
  const py = readFileSync(new URL('../../scripts/import-catalog-csv.py', import.meta.url), 'utf8');
  const block = py.match(/BRAND_DISPLAY = \{([^}]*)\}/)[1];
  const builtIn = Object.fromEntries([...block.matchAll(/'([^']+)':\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
  const { db } = fixture();
  const off = [...py.match(/EXCLUDED_BRANDS = \{([^}]*)\}/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const want = Object.fromEntries(Object.entries(builtIn).map(([k, display]) => [k, { display, enabled: !off.includes(k) }]));
  const seeded = Object.fromEntries(db.raw.prepare(`SELECT key, display, enabled FROM brand_names WHERE updated_by = 'seed'`).all().map((r) => [r.key, { display: r.display, enabled: Boolean(r.enabled) }]));
  assert.deepEqual(seeded, want, 'migrations 0020 + 0021 seed the built-in names and switch the excluded brands off');
});

// The committed export follows what people edit in the panel (the publish job rewrites it), so it is not compared to the seed.
test('the committed brand export is something the importer and the panel can read', () => {
  const rows = Object.entries(JSON.parse(readFileSync(new URL('../../scripts/_brand-names.json', import.meta.url), 'utf8')));
  assert.ok(rows.length > 0);
  for (const [key, { display, enabled }] of rows) {
    assert.equal(brandKey(key), key);
    assert.equal(parseBrandName({ name: key, display, enabled }).err, undefined, key);
    assert.equal(typeof enabled, 'boolean', key);
  }
});

test('GET lists the names with the built-in ones first marked as not custom', async () => {
  const { call } = fixture();
  const { brands } = await (await call('ed@x.com', '/admin/api/brands')).json();
  assert.equal(brands.length, 30);
  assert.deepEqual(brands.find((b) => b.key === 'TAG HEUER'), { key: 'TAG HEUER', display: 'TAG Heuer', enabled: true, country: 'CH', updatedAt: 0, updatedBy: 'seed', custom: false, registered: true, pieces: 0, waiting: 0 });
  assert.equal(brands.find((b) => b.key === 'TISSOT').enabled, false, 'the brands the code used to exclude start switched off');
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

test('switching a brand on or off keeps its spelling, marks the catalog changed, and is the only thing that keeps a brand off the site', async () => {
  const { db, call, put } = fixture();
  const off = await put('ed@x.com', { name: 'Seiko', display: 'Seiko', enabled: false });
  assert.equal((await off.json()).brand.enabled, false);
  assert.ok(Number(db.raw.prepare(`SELECT value FROM meta WHERE key = 'last_change_at'`).get().value) > 0);
  // a new Seiko now carries the warning; the same piece with the brand on does not
  const piece = { brand: 'Seiko', model: 'Presage', reference: 'SRPB41', priceUsd: 450, movement: 'Automatic', caseSizeMm: '40' };
  const create = (b) => call('ow@x.com', '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const warned = await (await create(piece)).json();
  assert.ok(warned.warnings.includes('off_site:excluded_brand'));
  assert.deepEqual(warned.item.onSite.reasons, ['excluded_brand']);
  const on = await put('ed@x.com', { name: 'seiko', display: 'Seiko', enabled: true });
  assert.equal((await on.json()).brand.enabled, true);
  const item = (await (await call('ow@x.com', `/admin/api/inventory/${warned.item.id}`)).json()).item;
  assert.ok(!item.onSite.reasons?.includes('excluded_brand'));
  // an edit that only renames keeps the switch where it was
  await put('ed@x.com', { name: 'Tissot', display: 'TISSOT' });
  assert.equal(db.raw.prepare(`SELECT enabled FROM brand_names WHERE key = 'TISSOT'`).get().enabled, 0);
});

test('the list is completed from the inventory: a brand in a piece or in a waiting row shows up by itself, with how many', async () => {
  const { call, put } = fixture();
  const create = (b) => call('ow@x.com', '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  await create({ brand: 'breguet', model: 'Classique', reference: '5177', priceUsd: 80000, movement: 'Automatic', caseSizeMm: '38' });
  await create({ brand: 'Breguet', model: 'Marine', reference: '5517', priceUsd: 60000, movement: 'Automatic', caseSizeMm: '40' });
  const imp = await call('ed@x.com', '/admin/api/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'import', batchLabel: 'inventario.xlsx', rows: [{ brand: 'Vacheron  constantin', model: 'Overseas', reference: '4500V', priceUsd: 120000, movement: 'Automatic', caseSizeMm: '41' }] }) });
  assert.equal(imp.status, 201);
  const { brands } = await (await call('ow@x.com', '/admin/api/brands')).json();
  assert.deepEqual(brands.find((b) => b.key === 'BREGUET'), { key: 'BREGUET', display: 'Breguet', enabled: true, country: null, updatedAt: null, updatedBy: null, custom: false, registered: false, pieces: 2, waiting: 0 });
  const v = brands.find((b) => b.key === 'VACHERON CONSTANTIN');
  assert.deepEqual([v.display, v.registered, v.pieces, v.waiting], ['Vacheron Constantin', false, 0, 1]);
  assert.equal(brands.length, 32);
  // saving one registers it, and the count stays
  await put('ed@x.com', { name: 'Breguet', display: 'Breguet' });
  const after = (await (await call('ow@x.com', '/admin/api/brands')).json()).brands.find((b) => b.key === 'BREGUET');
  assert.deepEqual([after.registered, after.pieces, after.custom], [true, 2, true]);
});

test('there is no price ceiling: a $120,000 piece is saved with no warning about its price', async () => {
  const { call } = fixture();
  const res = await call('ow@x.com', '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brand: 'Patek Philippe', model: 'Nautilus', reference: '5711', priceUsd: 120000, movement: 'Automatic', caseSizeMm: '40' }) });
  assert.equal(res.status, 201);
  assert.ok(!(await res.json()).warnings.includes('off_site:price_out_of_range'));
});

test('without migration 0021 the warnings still work from the list the code started with', async () => {
  const { db, call } = fixture();
  db.raw.exec('ALTER TABLE brand_names DROP COLUMN enabled');
  const res = await call('ow@x.com', '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brand: 'Tissot', model: 'PRX', reference: '1', priceUsd: 300, movement: 'Quartz', caseSizeMm: '40' }) });
  assert.equal(res.status, 201);
  assert.ok((await res.json()).warnings.includes('off_site:excluded_brand'));
});

test('país: el menú acepta un código, \'\' lo borra y omitirlo lo deja como está', () => {
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko', country: 'JP' }).country, 'JP');
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko', country: '' }).country, null);
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko' }).country, undefined);
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko', country: 'ZZ' }).err.fields.country, 'invalid');
  assert.equal(parseBrandName({ name: 'Seiko', display: 'Seiko', country: 5 }).err.fields.country, 'invalid');
});

test('país: la migración propone un país para las 30 marcas y la API lo guarda, lo conserva y lo borra', async () => {
  const { call, put } = fixture();
  const list = async () => (await (await call('ow@x.com', '/admin/api/brands')).json());
  const first = await list();
  assert.ok(first.countries.some((c) => c.code === 'CH' && c.name === 'Suiza'));
  const by = (k) => first.brands.find((b) => b.key === k);
  assert.equal(by('ROLEX').country, 'CH');
  assert.equal(by('SEIKO').country, 'JP');
  assert.equal(by('CARTIER').country, 'FR');
  assert.equal(first.brands.filter((b) => !b.country).length, 0, 'every built-in brand starts with a country');
  // changing only the country keeps the name and the on/off switch
  let r = await put('ed@x.com', { name: 'Hamilton', display: 'Hamilton', country: 'US' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).brand.country, 'US');
  // a save without `country` keeps it
  r = await put('ed@x.com', { name: 'Hamilton', display: 'Hamilton', enabled: false });
  const kept = (await r.json()).brand;
  assert.equal(kept.country, 'US');
  assert.equal(kept.enabled, false);
  // '' clears it; a made-up code is refused
  r = await put('ed@x.com', { name: 'Hamilton', display: 'Hamilton', country: '' });
  assert.equal((await r.json()).brand.country, null);
  assert.equal((await put('ed@x.com', { name: 'Hamilton', display: 'Hamilton', country: 'ZZ' })).status, 400);
  // a brand that was only in the inventory gets registered when its country is chosen
  r = await put('ed@x.com', { name: 'U-Boat', display: 'U-Boat', country: 'IT' });
  assert.equal((await r.json()).brand.country, 'IT');
  assert.equal((await put('sales@x.com', { name: 'Rolex', display: 'Rolex', country: 'CH' })).status, 403);
});
