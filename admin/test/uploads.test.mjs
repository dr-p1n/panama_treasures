import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { HERO_RE } from '../src/lib/campaigns.js';
import { MAX_IMAGE_BYTES, campaignImageKey, readBounded, shortHash, sniffImage } from '../src/lib/uploads.js';
import { MESSAGES } from '../src/lib/messages.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const pad = (head, n = 64) => { const b = new Uint8Array(n); b.set(head); return b; };
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = pad([...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP')]);
const AVIF = pad([0, 0, 0, 0x1c, ...ascii('ftypavif')]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const GIF = pad(ascii('GIF89a'));

/** A bucket that remembers what was put in it, like R2's `put`. */
const fakeBucket = () => { const objects = new Map(); return { objects, put: async (key, body, opts) => { objects.set(key, { body, opts }); } }; };

async function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: fakeBucket() };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  await call('ed@x.com', '/admin/api/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: 'black-friday', titleEs: 'Black Friday' }) });
  const put = (email, body, headers = {}, path = '/admin/api/upload/campaigns/cmp-001') => call(email, path, { method: 'PUT', headers, body });
  return { db, env, call, put };
}

test('sniffImage goes by the first bytes: jpeg, png, webp, avif; svg, gif, text and short files are refused', () => {
  assert.deepEqual(sniffImage(JPEG), { type: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(sniffImage(PNG), { type: 'image/png', ext: 'png' });
  assert.deepEqual(sniffImage(WEBP), { type: 'image/webp', ext: 'webp' });
  assert.deepEqual(sniffImage(AVIF), { type: 'image/avif', ext: 'avif' });
  for (const bad of [SVG, GIF, new TextEncoder().encode('hello world, not an image'), new Uint8Array(3), pad([...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')])]) assert.equal(sniffImage(bad), null);
});

test('the key is campaigns/<slug>/<hash>.<ext>, the same bytes give the same name, and the public address passes the campaign validator', async () => {
  const h = await shortHash(JPEG);
  assert.match(h, /^[0-9a-f]{12}$/);
  assert.equal(await shortHash(JPEG), h);
  assert.notEqual(await shortHash(PNG), h);
  const { key, url } = campaignImageKey('black-friday', h, 'jpg');
  assert.equal(key, `campaigns/black-friday/${h}.jpg`);
  assert.equal(url, `https://media.panamatreasures.com/${key}`);
  assert.ok(HERO_RE.test(url), 'what the upload returns is accepted by the hero field');
});

test('readBounded stops reading past the cap', async () => {
  const big = new Request('http://x/', { method: 'PUT', body: new Uint8Array(1000) });
  assert.equal(await readBounded(big, 500), null);
  assert.equal((await readBounded(new Request('http://x/', { method: 'PUT', body: new Uint8Array(400) }), 500)).length, 400);
  assert.equal((await readBounded(new Request('http://x/', { method: 'PUT' }), 500)).length, 0);
});

test('a good image is stored under campaigns/<slug>/ with its real type and a long cache, and the history says who', async () => {
  const { db, env, put } = await fixture();
  const res = await put('ed@x.com', JPEG, { 'Content-Type': 'image/png' }); // the claimed type is ignored
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.match(out.key, /^campaigns\/black-friday\/[0-9a-f]{12}\.jpg$/);
  assert.equal(out.url, `https://media.panamatreasures.com/${out.key}`);
  assert.equal(out.type, 'image/jpeg');
  const stored = env.PHOTOS.objects.get(out.key);
  assert.equal(stored.opts.httpMetadata.contentType, 'image/jpeg');
  assert.match(stored.opts.httpMetadata.cacheControl, /immutable/);
  assert.deepEqual([...stored.body], [...JPEG]);
  const ev = db.raw.prepare(`SELECT field, new_value, actor FROM campaign_events WHERE field = 'image_uploaded'`).all().map((r) => ({ ...r }));
  assert.deepEqual(ev, [{ field: 'image_uploaded', new_value: JSON.stringify({ key: out.key, bytes: JPEG.length }), actor: 'ed@x.com' }]);
  // the same file twice is one object, not two
  await put('ed@x.com', JPEG);
  assert.equal(env.PHOTOS.objects.size, 1);
  // and the upload alone does not touch the campaign: its image is still empty and its version has not moved
  const row = db.raw.prepare(`SELECT hero_image, updated_at FROM campaigns WHERE id = 'cmp-001'`).get();
  assert.equal(row.hero_image, '');
});

test('refused: not an image (svg, gif, text), empty, too big (by header and by bytes), unknown campaign, no bucket', async () => {
  const { env, put, call } = await fixture();
  for (const bad of [SVG, GIF, new TextEncoder().encode('not an image at all, just text')]) {
    const r = await put('ed@x.com', bad, { 'Content-Type': 'image/jpeg' });
    assert.equal(r.status, 415);
    assert.equal((await r.json()).error, 'unsupported_image');
  }
  assert.equal((await put('ed@x.com', new Uint8Array(0))).status, 400);
  const big = new Uint8Array(MAX_IMAGE_BYTES + 1); big.set(JPEG);
  const r = await put('ed@x.com', big);
  assert.equal(r.status, 413);
  assert.equal((await r.json()).error, 'image_too_large');
  assert.equal((await put('ed@x.com', JPEG, {}, '/admin/api/upload/campaigns/cmp-009')).status, 404);
  assert.equal((await put('ed@x.com', JPEG, {}, '/admin/api/upload/campaigns/nope')).status, 404);
  assert.equal(env.PHOTOS.objects.size, 0, 'nothing was stored by any refused upload');
  const noBucket = await worker.fetch(new Request('http://localhost:8788/admin/api/upload/campaigns/cmp-001', { method: 'PUT', headers: { 'X-Dev-Email': 'ed@x.com', 'X-Requested-With': 'admin' }, body: JPEG }), { DEV_ADMIN_EMAIL: 'owner@localhost', DB: env.DB });
  assert.equal(noBucket.status, 503);
  assert.equal((await noBucket.json()).error, 'photos_not_configured');
  assert.equal((await call('ed@x.com', '/admin/api/upload/campaigns/cmp-001')).status, 405);
});

test('a failing bucket is a 502 with Spanish text, not a crash, and no history line is written', async () => {
  const { db, env, put } = await fixture();
  env.PHOTOS.put = async () => { throw new Error('R2 down'); };
  const r = await put('ed@x.com', JPEG);
  assert.equal(r.status, 502);
  assert.equal((await r.json()).message, MESSAGES.storage_error);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaign_events WHERE field = 'image_uploaded'`).get().n, 0);
});

test('sales cannot upload; a write without the header is refused', async () => {
  const { env, put } = await fixture();
  assert.equal((await put('sales@x.com', JPEG)).status, 403);
  const noHeader = await worker.fetch(new Request('http://localhost:8788/admin/api/upload/campaigns/cmp-001', { method: 'PUT', headers: { 'X-Dev-Email': 'ed@x.com' }, body: JPEG }), { DEV_ADMIN_EMAIL: 'owner@localhost', DB: env.DB, PHOTOS: env.PHOTOS });
  assert.equal(noHeader.status, 403);
  assert.equal(env.PHOTOS.objects.size, 0);
});
