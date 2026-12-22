// Gate for copying admin-uploaded watch photos into the site. No Cloudflare, no wrangler: a local SQLite file and a local media server.
//   A  a JPG row is downloaded to catalog/<slug>.jpg; a second run changes nothing;
//   B  a PNG replacing a JPG removes the JPG (one live picture per piece), and the importer's PNG-or-JPG lookup finds it;
//   C  a failed download, a wrong type and a hash mismatch each skip that piece, and never delete the previous photo;
//   D  no item_photos table (migration 0010 not applied) is a clean no-op;
//   E  the back of a watch (item_photos_back) is copied to catalog/<slug>.back.<ext>, next to the front, never over it;
//   F  without migration 0019 the backs are skipped and the fronts are copied as always;
//   G  the side view and the detail (item_photos_side / _detail, migration 0023) are copied to <slug>.side.<ext> / <slug>.detail.<ext>;
//   H  without migration 0023 the front and the back are still copied;
//   I  a retouched copy in scripts/photo-overrides is published instead of the upload it is named after.
//
//   node --test scripts/test-watch-photos.mjs        # npm run test:watch-photos
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';

const work = mkdtempSync(join(tmpdir(), 'pt-watch-photos-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

const pad = (head, n = 64) => { const b = Buffer.alloc(n); Buffer.from(head).copy(b); return b; };
const JPG_A = pad([0xff, 0xd8, 0xff, 0xe0, 1]);
const JPG_B = pad([0xff, 0xd8, 0xff, 0xe0, 2]);
const PNG_A = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]);
const PNG_OLD = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);
const h12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);

/** A media host serving `objects` (key -> Buffer); anything else is 404. */
async function media(objects) {
  const server = createServer((req, res) => {
    const body = objects.get(decodeURIComponent(req.url.slice(1)));
    if (!body) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

function fixture(name, rows, { migrations = true, skip = [] } = {}) {
  const root = join(work, name);
  mkdirSync(join(root, 'public', 'images', 'watches', 'catalog'), { recursive: true });
  const path = join(work, `${name}.db`);
  const db = new DatabaseSync(path);
  const dir = join(REPO, 'migrations');
  for (const f of readdirSync(dir).sort()) {
    if (!migrations && f.startsWith('0010')) continue;
    if (skip.some((n) => f.startsWith(n))) continue;
    db.exec(readFileSync(join(dir, f), 'utf8'));
  }
  for (const [id, slug, ext, key, back, side, detail] of rows) {
    db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES (?, 'watch', ?, 'Available', 1000, 1, 1, 1)`).run(id, slug);
    if (key) db.prepare(`INSERT INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, ?, ?, 64, 1, 't')`).run(id, key, ext);
    if (back) db.prepare(`INSERT INTO item_photos_back (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, ?, ?, 64, 1, 't')`).run(id, back[1], back[0]);
    if (side) db.prepare(`INSERT INTO item_photos_side (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, ?, ?, 64, 1, 't')`).run(id, side[1], side[0]);
    if (detail) db.prepare(`INSERT INTO item_photos_detail (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, ?, ?, 64, 1, 't')`).run(id, detail[1], detail[0]);
  }
  db.close();
  return { root, path, dir: join(root, 'public', 'images', 'watches', 'catalog') };
}

const run = (f, base) => new Promise((resolve) => {
  execFile(process.execPath, [join(REPO, 'scripts', 'fetch-watch-photos-from-d1.mjs'), '--sqlite', f.path, '--root', f.root, '--media-base', base],
    (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stderr }));
});

test('A: an uploaded JPG is copied to catalog/<slug>.jpg and a second run changes nothing', async () => {
  const key = `watches/rolex-sub-1/${h12(JPG_A)}.jpg`;
  const f = fixture('a', [['pt-001', 'rolex-sub-1', 'jpg', key]]);
  const m = await media(new Map([[key, JPG_A]]));
  try {
    const first = await run(f, m.base);
    assert.equal(first.code, 0, first.stderr);
    assert.deepEqual(readFileSync(join(f.dir, 'rolex-sub-1.jpg')), JPG_A);
    const t = statSync(join(f.dir, 'rolex-sub-1.jpg')).mtimeMs;
    const second = await run(f, m.base);
    assert.match(second.stderr, /0 copied, 1 already current/);
    assert.equal(statSync(join(f.dir, 'rolex-sub-1.jpg')).mtimeMs, t);
  } finally { await m.close(); }
});

test('B: a PNG replaces a JPG (and a repo PNG is replaced by an uploaded JPG): never both on disk', async () => {
  const kp = `watches/omega-sea-1/${h12(PNG_A)}.png`;
  const f = fixture('b', [['pt-001', 'omega-sea-1', 'png', kp], ['pt-002', 'tudor-bb-1', 'jpg', `watches/tudor-bb-1/${h12(JPG_B)}.jpg`]]);
  writeFileSync(join(f.dir, 'omega-sea-1.jpg'), JPG_A); // an older photo of the other type
  writeFileSync(join(f.dir, 'tudor-bb-1.png'), PNG_A); // a photo the repo already had
  const m = await media(new Map([[kp, PNG_A], [`watches/tudor-bb-1/${h12(JPG_B)}.jpg`, JPG_B]]));
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(readdirSync(f.dir).sort(), ['omega-sea-1.png', 'tudor-bb-1.jpg']);
  } finally { await m.close(); }
});

test('C: a missing object, a wrong type and a hash mismatch skip the piece and keep its previous photo', async () => {
  const kMissing = `watches/a-1/${h12(JPG_A)}.jpg`;
  const kType = `watches/b-1/${h12(PNG_A)}.png`; // row says png, bytes are a JPG
  const kHash = `watches/c-1/${h12(JPG_A)}.jpg`; // bytes are a different JPG
  const f = fixture('c', [['pt-001', 'a-1', 'jpg', kMissing], ['pt-002', 'b-1', 'png', kType], ['pt-003', 'c-1', 'jpg', kHash]]);
  for (const s of ['a-1', 'b-1', 'c-1']) writeFileSync(join(f.dir, `${s}.png`), PNG_OLD);
  const m = await media(new Map([[kType, JPG_B], [kHash, JPG_B]]));
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /0 copied, 0 already current, 3 skipped/);
    assert.deepEqual(readdirSync(f.dir).sort(), ['a-1.png', 'b-1.png', 'c-1.png']);
    for (const s of ['a-1', 'b-1', 'c-1']) assert.deepEqual(readFileSync(join(f.dir, `${s}.png`)), PNG_OLD);
  } finally { await m.close(); }
});

test('C2: a key that is not watches/<this slug>/<hash>.<ext> is never fetched', async () => {
  const f = fixture('c2', [['pt-001', 'a-1', 'jpg', '../secrets/x.jpg'], ['pt-002', 'b-1', 'jpg', `watches/other/${h12(JPG_A)}.jpg`]]);
  const m = await media(new Map());
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0);
    assert.match(r.stderr, /unexpected photo key/);
    assert.deepEqual(readdirSync(f.dir), []);
  } finally { await m.close(); }
});

test('D: no item_photos table is a clean no-op, and no rows writes nothing', async () => {
  const none = fixture('d1', [], { migrations: false });
  const r = await run(none, 'http://127.0.0.1:9');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /migration 0010 not applied/);
  const empty = fixture('d2', []);
  assert.equal((await run(empty, 'http://127.0.0.1:9')).code, 0);
  assert.equal(existsSync(join(empty.dir, 'anything.jpg')), false);
});

test('E: the back is copied to <slug>.back.<ext> beside the front, replaces its own old type only, and a second run changes nothing', async () => {
  const kf = `watches/rolex-sub-1/${h12(JPG_A)}.jpg`;
  const kb = `watches/rolex-sub-1/back-${h12(PNG_A)}.png`;
  const f = fixture('e', [['pt-001', 'rolex-sub-1', 'jpg', kf, ['png', kb]]]);
  writeFileSync(join(f.dir, 'rolex-sub-1.back.jpg'), JPG_B); // an older back of the other type
  const m = await media(new Map([[kf, JPG_A], [kb, PNG_A]]));
  try {
    const first = await run(f, m.base);
    assert.equal(first.code, 0, first.stderr);
    assert.deepEqual(readdirSync(f.dir).sort(), ['rolex-sub-1.back.png', 'rolex-sub-1.jpg']);
    assert.deepEqual(readFileSync(join(f.dir, 'rolex-sub-1.jpg')), JPG_A, 'the front is the front');
    assert.deepEqual(readFileSync(join(f.dir, 'rolex-sub-1.back.png')), PNG_A);
    assert.match(first.stderr, /2 copied, 0 already current, 0 skipped \(of 2\)/);
    assert.match((await run(f, m.base)).stderr, /0 copied, 2 already current/);
  } finally { await m.close(); }
});

test('E2: a back with the wrong key or a bad download is skipped and the front still lands', async () => {
  const kf = `watches/a-1/${h12(JPG_A)}.jpg`;
  const f = fixture('e2', [['pt-001', 'a-1', 'jpg', kf, ['jpg', `watches/a-1/${h12(JPG_B)}.jpg`]]]); // a back must be named back-<hash>
  const m = await media(new Map([[kf, JPG_A]]));
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /unexpected photo key/);
    assert.deepEqual(readdirSync(f.dir), ['a-1.jpg']);
  } finally { await m.close(); }
});

test('F: no item_photos_back table (migration 0019 not applied) skips the backs and copies the fronts', async () => {
  const kf = `watches/a-1/${h12(JPG_A)}.jpg`;
  const f = fixture('f', [['pt-001', 'a-1', 'jpg', kf]], { skip: ['0019'] });
  const m = await media(new Map([[kf, JPG_A]]));
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /migration 0019 not applied/);
    assert.deepEqual(readdirSync(f.dir), ['a-1.jpg']);
  } finally { await m.close(); }
});

test('G: the side view and the detail land as <slug>.side.<ext> and <slug>.detail.<ext>, beside the front and the back', async () => {
  const kf = `watches/a-1/${h12(JPG_A)}.jpg`;
  const kb = `watches/a-1/back-${h12(PNG_A)}.png`;
  const ks = `watches/a-1/side-${h12(JPG_B)}.jpg`;
  const kd = `watches/a-1/detail-${h12(PNG_OLD)}.png`;
  const f = fixture('g', [['pt-001', 'a-1', 'jpg', kf, ['png', kb], ['jpg', ks], ['png', kd]]]);
  const m = await media(new Map([[kf, JPG_A], [kb, PNG_A], [ks, JPG_B], [kd, PNG_OLD]]));
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(readdirSync(f.dir).sort(), ['a-1.back.png', 'a-1.detail.png', 'a-1.jpg', 'a-1.side.jpg']);
    assert.deepEqual(readFileSync(join(f.dir, 'a-1.side.jpg')), JPG_B);
    assert.deepEqual(readFileSync(join(f.dir, 'a-1.detail.png')), PNG_OLD);
    assert.match(r.stderr, /4 copied, 0 already current, 0 skipped \(of 4\)/);
    assert.match((await run(f, m.base)).stderr, /0 copied, 4 already current/);
  } finally { await m.close(); }
});

test('H: no side/detail tables (migration 0023 not applied) skips them and still copies the front and the back', async () => {
  const kf = `watches/a-1/${h12(JPG_A)}.jpg`;
  const kb = `watches/a-1/back-${h12(PNG_A)}.png`;
  const f = fixture('h', [['pt-001', 'a-1', 'jpg', kf, ['png', kb]]], { skip: ['0023'] });
  const m = await media(new Map([[kf, JPG_A], [kb, PNG_A]]));
  try {
    const r = await run(f, m.base);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /migration 0023 not applied/);
    assert.deepEqual(readdirSync(f.dir).sort(), ['a-1.back.png', 'a-1.jpg']);
  } finally { await m.close(); }
});

test('I: a retouched copy named after the upload hash is published instead of the upload, without downloading it', async () => {
  const key = `watches/a-1/${h12(JPG_A)}.jpg`;
  const f = fixture('i', [['pt-001', 'a-1', 'jpg', key]]);
  mkdirSync(join(f.root, 'scripts', 'photo-overrides'), { recursive: true });
  writeFileSync(join(f.root, 'scripts', 'photo-overrides', `${h12(JPG_A)}.jpg`), JPG_B);
  writeFileSync(join(f.dir, 'a-1.jpg'), JPG_A);
  const first = await run(f, 'http://127.0.0.1:9');
  assert.equal(first.code, 0, first.stderr);
  assert.deepEqual(readFileSync(join(f.dir, 'a-1.jpg')), JPG_B);
  assert.match((await run(f, 'http://127.0.0.1:9')).stderr, /0 copied, 1 already current/);
});
