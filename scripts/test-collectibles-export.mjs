// Gate for the collectibles export. No network, no wrangler.
//   A  no collectibles -> [] and a second run changes nothing; a D1 without migration 0035 changes nothing and exits 0;
//   B  only Available and Reserved pieces with a photo are exported, in catalog order; never the store's code or the certificate number;
//   C  a photo is copied from the media host (hash and type checked); a failed download keeps what is there, or leaves the piece out;
//   D  deterministic output, and a failing query throws and leaves the files as they were.
//
//   node --test scripts/test-collectibles-export.mjs        # npm run test:collectibles-export
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';

const work = mkdtempSync(join(tmpdir(), 'pt-collectibles-'));
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
const hash12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
const keyOf = (slug) => `collectibles/${slug}/${hash12(JPEG)}.jpg`;

// The media host: serves the one test picture under any slug's key, except slugs that contain "missing".
const server = createServer((req, res) => {
  if (!req.url.includes('missing') && req.url.endsWith(`/${hash12(JPEG)}.jpg`)) { res.writeHead(200); res.end(JPEG); } else { res.writeHead(404); res.end(); }
});
let base;
test.before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.close(); rmSync(work, { recursive: true, force: true }); });

function fixture(name, seed, { before = null } = {}) {
  const root = join(work, name);
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  writeFileSync(join(root, 'src', 'data', 'collectibles.json'), '[]\n');
  const path = join(work, `${name}.db`);
  const db = new DatabaseSync(path);
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) if (!before || f < before) db.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  seed?.(db);
  db.close();
  return { root, path };
}
let n = 0;
const piece = (db, { id, slug, status = 'Available', price = 100, category = 'coin', titleEs = 'Balboa', titleEn = '', country = 'PA', year = '1931', material = 'Plata', fineness = 900, weight = 26.73, grader = 'none', grade = '', cert = '', code = null, photo = true }) => {
  db.prepare(`INSERT INTO items (id, kind, slug, line, status, price_usd, sort_order, created_at, updated_at) VALUES (?, 'jewelry', ?, 'collectible', ?, ?, ?, 1, 1)`).run(id, slug, status, price, ++n);
  db.prepare(`INSERT INTO collectible_specs (item_id, category, title_es, title_en, issuer_country, year_num, year_text, material, fineness, weight_g, grader, grade, cert_number, internal_code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, category, titleEs, titleEn, country, Number(year) || null, year, material, fineness, weight, grader, grade, cert, code);
  if (photo) db.prepare(`INSERT INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, ?, 'jpg', 10, 1, 't')`).run(id, typeof photo === 'string' ? photo : keyOf(slug));
};
// Async on purpose: the media host is served by this same process, so a blocking spawn would deadlock.
const run = (fx) => new Promise((resolve) => {
  const p = spawn(process.execPath, [join(REPO, 'scripts', 'export-collectibles-from-d1.mjs'), '--sqlite', fx.path, '--root', fx.root, '--media-base', base]);
  let stderr = ''; p.stderr.on('data', (d) => { stderr += d; }); p.on('close', (status) => resolve({ status, stderr }));
});
const out = (fx) => readFileSync(join(fx.root, 'src', 'data', 'collectibles.json'), 'utf8');
const photo = (fx, name) => join(fx.root, 'public', 'images', 'collectibles', name);

test('A: no collectibles leaves []; a D1 without migration 0035 changes nothing and exits 0', async () => {
  const fx = fixture('a');
  const r = await run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(fx), '[]\n');
  assert.match(r.stderr, /Exported 0 collectible\(s\) \(unchanged\)/);
  const old = fixture('a2', null, { before: '0035' });
  writeFileSync(join(old.root, 'src', 'data', 'collectibles.json'), '[{"keep":"me"}]\n');
  const r2 = await run(old);
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stderr, /migration 0035 not applied/);
  assert.equal(out(old), '[{"keep":"me"}]\n');
});

test('B: Available and Reserved with a photo, in catalog order; no Sold, no jewelry, no photo-less piece, no internal code or certificate number', async () => {
  const fx = fixture('b', (db) => {
    piece(db, { id: 'pc-001', slug: 'coin-balboa-1931', price: 250, grader: 'PCGS', grade: 'MS 65 RD', cert: 'CERT-SECRET-1', code: 'CODE-SECRET-1' });
    piece(db, { id: 'pc-002', slug: 'banknote-dolar', category: 'banknote', titleEs: 'Billete', material: 'Papel', fineness: null, weight: 1, grader: 'PMG', grade: '66', status: 'Reserved' });
    piece(db, { id: 'pc-003', slug: 'medal-vendida', category: 'medal', status: 'Sold' });
    piece(db, { id: 'pc-004', slug: 'coin-sin-foto', photo: false });
    db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES ('pj-001', 'jewelry', 'ring', 'Available', 100, 99, 1, 1)`).run();
  });
  const r = await run(fx);
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(out(fx));
  assert.deepEqual(data.map((p) => p.id), ['pc-001', 'pc-002']);
  assert.deepEqual(data[0], {
    id: 'pc-001', slug: 'coin-balboa-1931', category: 'coin', titleEs: 'Balboa', titleEn: '', country: 'PA', denomination: '', year: '1931', yearNum: 1931,
    mintMark: '', catalogRef: '', material: 'Plata', fineness: 900, weightG: 26.73, diameterMm: 0, grader: 'PCGS', grade: 'MS 65 RD', status: 'Available',
    priceUsd: 250, image: '/images/collectibles/coin-balboa-1931.jpg',
  });
  assert.equal(data[1].status, 'Reserved');
  assert.doesNotMatch(out(fx), /SECRET/);
  assert.match(r.stderr, /without photo: 1/);
});

test('C: a photo is copied and checked; a failed download keeps the previous file, or leaves a new piece out', async () => {
  const fx = fixture('c', (db) => {
    piece(db, { id: 'pc-001', slug: 'coin-ok' });
    piece(db, { id: 'pc-002', slug: 'coin-missing-old' });
    piece(db, { id: 'pc-003', slug: 'coin-missing-new' });
    piece(db, { id: 'pc-004', slug: 'coin-wrong-key', photo: keyOf('coin-ok') });
  });
  mkdirSync(join(fx.root, 'public', 'images', 'collectibles'), { recursive: true });
  writeFileSync(photo(fx, 'coin-missing-old.jpg'), 'old photo');
  const r = await run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(out(fx)).map((p) => p.id), ['pc-001', 'pc-002']);
  assert.deepEqual(readFileSync(photo(fx, 'coin-ok.jpg')), JPEG);
  assert.equal(readFileSync(photo(fx, 'coin-missing-old.jpg'), 'utf8'), 'old photo');
  assert.ok(!existsSync(photo(fx, 'coin-missing-new.jpg')));
  assert.ok(!existsSync(photo(fx, 'coin-wrong-key.jpg')));
  assert.match(r.stderr, /Skipped photo of coin-wrong-key: unexpected key/);
});

test('D: deterministic output; a failing query throws and leaves the files exactly as they were', async () => {
  const fx = fixture('d', (db) => { piece(db, { id: 'pc-001', slug: 'coin-a' }); piece(db, { id: 'pc-002', slug: 'coin-b' }); });
  assert.equal((await run(fx)).status, 0);
  const first = out(fx);
  const again = await run(fx);
  assert.match(again.stderr, /\(unchanged\)/);
  assert.equal(out(fx), first);
  const bad = await run({ root: fx.root, path: join(work, 'does-not-exist.db') });
  assert.notEqual(bad.status, 0);
  assert.equal(out(fx), first);
});
