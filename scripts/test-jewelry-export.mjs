// Gate for the jewelry export. No network, no wrangler.
//   A  no jewelry -> [] and a second run changes nothing; a D1 without migration 0013 changes nothing and exits 0;
//   B  only Available and Reserved pieces are exported, in catalog order, with the specs and the listed count;
//   C  a photo is copied from the media host (hash and type checked); a failed download keeps what is there;
//   D  deterministic output, and a failing query throws and leaves the files as they were.
//
//   node --test scripts/test-jewelry-export.mjs        # npm run test:jewelry-export
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';

const work = mkdtempSync(join(tmpdir(), 'pt-jewelry-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
const hash12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);

function fixture(name, seed, { skipMigration = null } = {}) {
  const root = join(work, name);
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  writeFileSync(join(root, 'src', 'data', 'jewelry.json'), '[]\n');
  writeFileSync(join(root, 'src', 'data', 'jewelry-count.json'), '{ "listed": 0 }\n');
  const path = join(work, `${name}.db`);
  const db = new DatabaseSync(path);
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) if (f !== skipMigration) db.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  seed?.(db);
  db.close();
  return { root, path };
}
let n = 0;
const jewel = (db, { id, kind = 'jewelry', slug, status = 'Available', price = 1000, sort, category = 'ring', titleEs = 'Anillo', titleEn = '', ref = '', material = 'Oro 18k', weight = 3.2, stones = '', cert = 0, box = 1, photo = null }) => {
  db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, 1)`).run(id, kind, slug, status, price, sort ?? ++n);
  db.prepare(`INSERT INTO jewelry_specs (item_id, category, title_es, title_en, reference, material, weight_g, stones, has_certificate, has_box) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, category, titleEs, titleEn, ref, material, weight, stones, cert, box);
  if (photo) db.prepare(`INSERT INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, ?, ?, 10, 1, 't')`).run(id, photo.key, photo.ext);
};
const run = (fx, extra = []) => spawnSync(process.execPath, [join(REPO, 'scripts', 'export-jewelry-from-d1.mjs'), '--sqlite', fx.path, '--root', fx.root, ...extra], { encoding: 'utf8' });
const out = (fx) => readFileSync(join(fx.root, 'src', 'data', 'jewelry.json'), 'utf8');
const count = (fx) => JSON.parse(readFileSync(join(fx.root, 'src', 'data', 'jewelry-count.json'), 'utf8'));

test('A: no jewelry leaves [] and 0 listed; a D1 without migration 0013 changes nothing and exits 0', () => {
  const fx = fixture('a');
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(fx), '[]\n');
  assert.deepEqual(count(fx), { listed: 0 });
  assert.match(r.stderr, /Exported 0 jewelry piece\(s\) \(unchanged\)/);
  const old = fixture('a2', null, { skipMigration: '0013_jewelry.sql' });
  writeFileSync(join(old.root, 'src', 'data', 'jewelry.json'), '[{"keep":"me"}]\n');
  const r2 = run(old);
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stderr, /migration 0013 not applied/);
  assert.equal(out(old), '[{"keep":"me"}]\n');
});

test('B: Available and Reserved are exported in catalog order with their specs; Sold and watches are not', () => {
  const fx = fixture('b', (db) => {
    jewel(db, { id: 'pj-001', slug: 'ring-anillo-j1', ref: 'J1', stones: 'Diamante', cert: 1, price: 1200 });
    jewel(db, { id: 'pg-001', kind: 'gem', slug: 'gem-esmeralda', category: 'gem', titleEs: 'Esmeralda', material: 'Esmeralda', weight: 1.8, price: 900 });
    jewel(db, { id: 'pj-002', slug: 'necklace-collar', category: 'necklace', titleEs: 'Collar', status: 'Reserved' });
    jewel(db, { id: 'pj-003', slug: 'ring-vendido', status: 'Sold' });
    db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES ('pt-001', 'watch', 'w', 'Available', 100, 99, 1, 1)`).run();
  });
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(out(fx));
  assert.deepEqual(data.map((p) => p.id), ['pj-001', 'pg-001', 'pj-002']);
  assert.deepEqual(data[0], {
    id: 'pj-001', slug: 'ring-anillo-j1', category: 'ring', titleEs: 'Anillo', titleEn: '', reference: 'J1', material: 'Oro 18k', weightG: 3.2, stones: 'Diamante',
    hasCertificate: true, hasBox: true, status: 'Available', priceUsd: 1200, image: '',
  });
  assert.equal(data[2].status, 'Reserved');
  assert.deepEqual(count(fx), { listed: 2 });
});

test('C: a photo is copied from the media host, checked by hash and type; a failed download keeps the previous file', async () => {
  const key = `jewelry/ring-anillo-j1/${hash12(JPEG)}.jpg`;
  const server = createServer((req, res) => { if (req.url === `/${key}`) { res.writeHead(200); res.end(JPEG); } else { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const fx = fixture('c', (db) => {
      jewel(db, { id: 'pj-001', slug: 'ring-anillo-j1', photo: { key, ext: 'jpg' } });
      jewel(db, { id: 'pj-002', slug: 'ring-missing', photo: { key: `jewelry/ring-missing/${'a'.repeat(12)}.jpg`, ext: 'jpg' } });
    });
    mkdirSync(join(fx.root, 'public', 'images', 'jewelry'), { recursive: true });
    writeFileSync(join(fx.root, 'public', 'images', 'jewelry', 'ring-missing.jpg'), 'old photo');
    const r = await new Promise((resolve) => {
      const p = spawn(process.execPath, [join(REPO, 'scripts', 'export-jewelry-from-d1.mjs'), '--sqlite', fx.path, '--root', fx.root, '--media-base', base]);
      let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('close', (code) => resolve({ code, err }));
    });
    assert.equal(r.code, 0, r.err);
    const data = JSON.parse(out(fx));
    assert.equal(data[0].image, '/images/jewelry/ring-anillo-j1.jpg');
    assert.deepEqual(readFileSync(join(fx.root, 'public', 'images', 'jewelry', 'ring-anillo-j1.jpg')), JPEG);
    assert.equal(data[1].image, '/images/jewelry/ring-missing.jpg');
    assert.equal(readFileSync(join(fx.root, 'public', 'images', 'jewelry', 'ring-missing.jpg'), 'utf8'), 'old photo');
    assert.match(r.err, /Skipped photo of ring-missing/);
  } finally { server.close(); }
});

test('D: deterministic output; a failing query throws and leaves the files exactly as they were', () => {
  const fx = fixture('d', (db) => { jewel(db, { id: 'pj-001', slug: 'ring-a' }); jewel(db, { id: 'pj-002', slug: 'ring-b' }); });
  assert.equal(run(fx).status, 0);
  const first = out(fx);
  const again = run(fx);
  assert.match(again.stderr, /\(unchanged\)/);
  assert.equal(out(fx), first);
  const bad = run({ root: fx.root, path: join(work, 'does-not-exist.db') });
  assert.notEqual(bad.status, 0);
  assert.equal(out(fx), first);
  assert.ok(!existsSync(join(fx.root, 'public', 'images', 'jewelry', 'x')));
});

test('E: --respect-release-gate (production): not exported until the line `public` is in the allow-list; without the flag (staging) it exports', () => {
  const seed = (db) => jewel(db, { id: 'pj-001', slug: 'ring-a', titleEs: 'Anillo A' });
  const fx = fixture('e', seed);
  mkdirSync(join(fx.root, '.github'), { recursive: true });
  writeFileSync(join(fx.root, '.github', 'release-allowed-jewelry.txt'), '# private\n');
  const r = run(fx, ['--respect-release-gate']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /not approved for production/);
  assert.equal(out(fx), '[]\n');
  assert.deepEqual(count(fx), { listed: 0 });
  // a missing allow-list is "not approved" too, never "approved"
  rmSync(join(fx.root, '.github', 'release-allowed-jewelry.txt'));
  assert.equal(run(fx, ['--respect-release-gate']).status, 0);
  assert.equal(out(fx), '[]\n');
  // staging passes no flag: the piece is exported
  assert.equal(run(fx).status, 0);
  assert.match(out(fx), /ring-a/);
  // once the shop opens the catalog, main exports it as well
  const fy = fixture('e2', seed);
  mkdirSync(join(fy.root, '.github'), { recursive: true });
  writeFileSync(join(fy.root, '.github', 'release-allowed-jewelry.txt'), '# open\npublic\n');
  assert.equal(run(fy, ['--respect-release-gate']).status, 0);
  assert.match(out(fy), /ring-a/);
});
