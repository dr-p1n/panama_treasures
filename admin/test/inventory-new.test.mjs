// "Nueva pieza" and the catalog photo: creating a watch from the admin, and attaching a JPG or PNG to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { kebab, parseNewItem, slugFor } from '../src/lib/inventory.js';
import { watchPhotoKey } from '../src/lib/uploads.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const pad = (head, n = 64) => { const b = new Uint8Array(n); b.set(head); return b; };
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = pad([...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP')]);

const fakeBucket = () => { const objects = new Map(); return { objects, put: async (key, body, opts) => { objects.set(key, { body, opts }); } }; };

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: fakeBucket() };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const create = (email, body) => call(email, '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const upload = (email, id, bytes) => call(email, `/admin/api/photos/${id}`, { method: 'PUT', body: bytes });
  const uploadBack = (email, id, bytes) => call(email, `/admin/api/photos/${id}?side=back`, { method: 'PUT', body: bytes });
  return { db, env, call, create, upload, uploadBack };
}

const NEW = { brand: 'Rolex', model: 'Submariner', reference: '124060', priceUsd: 12500, movement: 'Automatic', caseSizeMm: '41', hasBox: true, hasPapers: false };

test('the slug is the importer\'s: kebab brand, model, reference, empty parts dropped', () => {
  assert.equal(kebab('  TAG Heuer! '), 'tag-heuer');
  assert.equal(slugFor({ brand: 'Rolex', model: 'Submariner Date', reference: '126610LN' }), 'rolex-submariner-date-126610ln');
  assert.equal(slugFor({ brand: 'Omega', model: 'Seamaster', reference: '' }), 'omega-seamaster');
});

test('parseNewItem: required fields, role, defaults, unknown fields', () => {
  assert.equal(parseNewItem(NEW, 'sales').err.status, 403);
  assert.equal(parseNewItem(NEW, 'owner').d.slug, 'rolex-submariner-124060');
  const bad = parseNewItem({ brand: '', model: '', priceUsd: 'x', hasBox: 'maybe' }, 'editor').err;
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.fields).sort(), ['brand', 'hasBox', 'model', 'priceUsd']);
  const min = parseNewItem({ brand: 'Tudor', model: 'Black Bay', priceUsd: '3400' }, 'owner').d;
  assert.deepEqual([min.status, min.movement, min.caseSizeMm, min.hasBox, min.hasPapers, min.reference], ['Available', 'Automatic', 0, false, false, '']);
  assert.equal(parseNewItem({ ...NEW, color: 'blue' }, 'owner').err.fields.color, 'unknown');
});

test('POST /admin/api/inventory (an owner) creates the piece, its specs and a "created" event, with the next pt- id', async () => {
  const { db, create, call } = fixture();
  const res = await create('ow@x.com', NEW);
  assert.equal(res.status, 201);
  const { item, warnings } = await res.json();
  assert.equal(item.id, 'pt-007');
  assert.equal(item.slug, 'rolex-submariner-124060');
  assert.equal(item.priceUsd, 12500);
  assert.equal(item.status, 'Available');
  assert.equal(item.sortOrder, 7);
  assert.equal(item.hasBox, true);
  assert.equal(item.photo, null);
  assert.ok(warnings.includes('off_site:no_photo'));
  const ev = db.raw.prepare(`SELECT field, new_value, actor FROM item_events WHERE item_id = 'pt-007'`).all();
  assert.deepEqual(ev.map((e) => [e.field, e.new_value, e.actor]), [['created', 'rolex-submariner-124060', 'ow@x.com']]);
  assert.ok(Number(db.raw.prepare(`SELECT value FROM meta WHERE key = 'last_change_at'`).get().value) > T0);
  const list = await (await call('ed@x.com', '/admin/api/inventory')).json();
  assert.equal(list.items.length, 7);
  assert.equal(list.items.at(-1).id, 'pt-007');
});

test('ids are never reused and a second piece gets the next number', async () => {
  const { create } = fixture();
  assert.equal((await (await create('ow@x.com', NEW)).json()).item.id, 'pt-007');
  assert.equal((await (await create('ow@x.com', { ...NEW, reference: '124061' })).json()).item.id, 'pt-008');
});

test('the same brand, model and reference is refused, not overwritten', async () => {
  const { create } = fixture();
  await create('ed@x.com', NEW);
  const again = await create('ed@x.com', NEW);
  assert.equal(again.status, 409);
  assert.equal((await again.json()).error, 'slug_taken');
});

test('sales cannot add a piece; a bad body is a 400 with the fields named', async () => {
  const { create, db } = fixture();
  const denied = await create('sales@x.com', NEW);
  assert.equal(denied.status, 403);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM items`).get().n, 6);
  const bad = await create('ed@x.com', { brand: 'Rolex' });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys((await bad.json()).fields).sort(), ['model', 'priceUsd']);
});

test('photo upload: a JPG goes to the bucket as watches/<slug>/<hash>.jpg and is recorded with an event', async () => {
  const { db, env, create, upload } = fixture();
  const { item } = await (await create('ow@x.com', NEW)).json();
  const res = await upload('ed@x.com', item.id, JPEG);
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.match(out.item.photo.key, /^watches\/rolex-submariner-124060\/[0-9a-f]{12}\.jpg$/);
  assert.equal(out.item.photo.url, `https://media.panamatreasures.com/${out.item.photo.key}`);
  assert.equal(env.PHOTOS.objects.size, 1);
  assert.equal(env.PHOTOS.objects.get(out.item.photo.key).opts.httpMetadata.contentType, 'image/jpeg');
  const row = db.raw.prepare(`SELECT key, ext, uploaded_by FROM item_photos WHERE item_id = ?`).get(item.id);
  assert.deepEqual([row.ext, row.uploaded_by], ['jpg', 'ed@x.com']);
  assert.deepEqual(db.raw.prepare(`SELECT field FROM item_events WHERE item_id = ? ORDER BY id`).all(item.id).map((e) => e.field), ['created', 'photo']);
  assert.ok(out.item.updatedAt > item.updatedAt, 'the piece counts as changed, so the next publish carries the photo');
});

test('replacing a photo keeps one row and records the old key in the event', async () => {
  const { db, create, upload } = fixture();
  const { item } = await (await create('ow@x.com', NEW)).json();
  const first = (await (await upload('ow@x.com', item.id, JPEG)).json()).item.photo.key;
  const second = (await (await upload('ow@x.com', item.id, PNG)).json()).item.photo.key;
  assert.notEqual(first, second);
  assert.match(second, /\.png$/);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos WHERE item_id = ?`).get(item.id).n, 1);
  const ev = db.raw.prepare(`SELECT old_value, new_value FROM item_events WHERE item_id = ? AND field = 'photo' ORDER BY id DESC`).get(item.id);
  assert.deepEqual([ev.old_value, ev.new_value], [first, second]);
});

test('photo upload refuses WebP (the importer reads JPG and PNG), SVG-like text, empty bodies, big files and sales', async () => {
  const { env, create, upload } = fixture();
  const { item } = await (await create('ow@x.com', NEW)).json();
  const webp = await upload('ow@x.com', item.id, WEBP);
  assert.equal(webp.status, 415);
  assert.equal((await webp.json()).error, 'unsupported_watch_photo');
  assert.equal((await upload('ow@x.com', item.id, new TextEncoder().encode('<svg></svg> not an image at all'))).status, 415);
  assert.equal((await upload('ow@x.com', item.id, new Uint8Array(0))).status, 400);
  assert.equal((await upload('ow@x.com', item.id, new Uint8Array(7 * 1024 * 1024))).status, 413);
  assert.equal((await upload('sales@x.com', item.id, JPEG)).status, 403);
  assert.equal(env.PHOTOS.objects.size, 0);
});

test('photo upload for a piece that does not exist is a 404 and writes nothing', async () => {
  const { env, upload } = fixture();
  assert.equal((await upload('ed@x.com', 'pt-999', JPEG)).status, 404);
  assert.equal(env.PHOTOS.objects.size, 0);
});

test('a new piece with no photo says "sin foto"; once it has one it is pending for the next publish', async () => {
  const { db, call, create, upload } = fixture();
  db.raw.exec(`INSERT INTO meta (key, value) VALUES ('last_published_at', '${T0 + 1000}'), ('published_state', '{}')`);
  const { item } = await (await create('ow@x.com', NEW)).json();
  assert.deepEqual(item.onSite, { state: 'off', reasons: ['no_photo'] });
  await upload('ed@x.com', item.id, PNG);
  const after = (await (await call('ed@x.com', `/admin/api/inventory/${item.id}`)).json()).item;
  assert.equal(after.onSite.state, 'pending');
});

test('watchPhotoKey is content-addressed under watches/<slug>/', () => {
  assert.deepEqual(watchPhotoKey('a-b', 'abc123abc123', 'png'), { key: 'watches/a-b/abc123abc123.png', url: 'https://media.panamatreasures.com/watches/a-b/abc123abc123.png' });
});

test('the editor sees the same routes through roles: photos and inventory are open to owner and editor', async () => {
  const { call } = fixture();
  assert.equal((await call('sales@x.com', '/admin/api/photos/pt-001', { method: 'PUT', body: JPEG })).status, 403);
  assert.equal((await call('ed@x.com', '/admin/api/photos/pt-001', { method: 'GET' })).status, 405);
});

test('back photo: ?side=back is stored as watches/<slug>/back-<hash>.<ext> in item_photos_back and leaves the front alone', async () => {
  const { db, env, create, upload, uploadBack } = fixture();
  const { item } = await (await create('ow@x.com', NEW)).json();
  assert.equal(item.photoBack, null);
  const front = (await (await upload('ow@x.com', item.id, JPEG)).json()).item.photo.key;
  const res = await uploadBack('ed@x.com', item.id, PNG);
  assert.equal(res.status, 200);
  const out = (await res.json()).item;
  assert.match(out.photoBack.key, /^watches\/rolex-submariner-124060\/back-[0-9a-f]{12}\.png$/);
  assert.equal(out.photoBack.url, `https://media.panamatreasures.com/${out.photoBack.key}`);
  assert.equal(out.photo.key, front, 'the front is the same photo as before');
  assert.equal(env.PHOTOS.objects.size, 2);
  assert.equal(env.PHOTOS.objects.get(out.photoBack.key).opts.httpMetadata.contentType, 'image/png');
  const row = db.raw.prepare(`SELECT key, ext, uploaded_by FROM item_photos_back WHERE item_id = ?`).get(item.id);
  assert.deepEqual({ ...row }, { key: out.photoBack.key, ext: 'png', uploaded_by: 'ed@x.com' });
  assert.equal(db.raw.prepare(`SELECT key FROM item_photos WHERE item_id = ?`).get(item.id).key, front);
  assert.deepEqual(db.raw.prepare(`SELECT field FROM item_events WHERE item_id = ? ORDER BY id`).all(item.id).map((e) => e.field), ['created', 'photo', 'photo_back']);
  assert.ok(out.updatedAt > item.updatedAt, 'the back counts as a change for the next publish');
});

test('back photo: replacing keeps one row and records the old key; it never counts as the front for "sin foto"', async () => {
  const { db, call, create, upload, uploadBack } = fixture();
  db.raw.exec(`INSERT INTO meta (key, value) VALUES ('last_published_at', '${T0 + 1000}'), ('published_state', '{}')`);
  const { item } = await (await create('ow@x.com', NEW)).json();
  const first = (await (await uploadBack('ow@x.com', item.id, JPEG)).json()).item.photoBack.key;
  const second = (await (await uploadBack('ow@x.com', item.id, PNG)).json()).item.photoBack.key;
  assert.notEqual(first, second);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos_back WHERE item_id = ?`).get(item.id).n, 1);
  const ev = db.raw.prepare(`SELECT old_value, new_value FROM item_events WHERE item_id = ? AND field = 'photo_back' ORDER BY id DESC`).get(item.id);
  assert.deepEqual([ev.old_value, ev.new_value], [first, second]);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos WHERE item_id = ?`).get(item.id).n, 0);
  const after = (await (await call('ow@x.com', `/admin/api/inventory/${item.id}`)).json()).item;
  assert.deepEqual(after.onSite, { state: 'off', reasons: ['no_photo'] }, 'a back alone does not put a piece on the site');
  assert.equal(after.photoBack.key, second);
});

test('back photo: same rules as the front (JPG or PNG, 6 MB, owner and editor), and any other side is refused', async () => {
  const { env, call, create, uploadBack } = fixture();
  const { item } = await (await create('ow@x.com', NEW)).json();
  assert.equal((await uploadBack('ow@x.com', item.id, WEBP)).status, 415);
  assert.equal((await uploadBack('ow@x.com', item.id, new Uint8Array(0))).status, 400);
  assert.equal((await uploadBack('ow@x.com', item.id, new Uint8Array(7 * 1024 * 1024))).status, 413);
  assert.equal((await uploadBack('sales@x.com', item.id, JPEG)).status, 403);
  assert.equal((await uploadBack('ow@x.com', 'pt-999', JPEG)).status, 404);
  const bad = await call('ow@x.com', `/admin/api/photos/${item.id}?side=left`, { method: 'PUT', body: JPEG });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, 'invalid_side');
  assert.equal(env.PHOTOS.objects.size, 0);
});

test('watchPhotoKey: the back has its own name so it can never overwrite the front', () => {
  assert.equal(watchPhotoKey('a-b', 'abc123abc123', 'jpg', 'back').key, 'watches/a-b/back-abc123abc123.jpg');
  assert.equal(watchPhotoKey('a-b', 'abc123abc123', 'jpg', 'front').key, watchPhotoKey('a-b', 'abc123abc123', 'jpg').key);
});

test('side view and detail: ?side=side|detail are stored in their own tables, keyed side-/detail-, and leave the front and the back alone', async () => {
  const { db, env, call, create, upload, uploadBack } = fixture();
  const { item } = await (await create('ow@x.com', NEW)).json();
  assert.equal(item.photoSide, null);
  assert.equal(item.photoDetail, null);
  const front = (await (await upload('ow@x.com', item.id, JPEG)).json()).item.photo.key;
  const back = (await (await uploadBack('ow@x.com', item.id, PNG)).json()).item.photoBack.key;
  const put = (side, bytes) => call('ed@x.com', `/admin/api/photos/${item.id}?side=${side}`, { method: 'PUT', body: bytes });
  const s = await put('side', PNG);
  assert.equal(s.status, 200);
  const d = await put('detail', JPEG);
  assert.equal(d.status, 200);
  const out = (await d.json()).item;
  assert.match(out.photoDetail.key, /^watches\/rolex-submariner-124060\/detail-[0-9a-f]{12}\.jpg$/);
  assert.match(out.photoSide.key, /^watches\/rolex-submariner-124060\/side-[0-9a-f]{12}\.png$/);
  assert.equal(out.photo.key, front);
  assert.equal(out.photoBack.key, back);
  assert.equal(env.PHOTOS.objects.size, 4);
  assert.equal(db.raw.prepare(`SELECT uploaded_by FROM item_photos_side WHERE item_id = ?`).get(item.id).uploaded_by, 'ed@x.com');
  assert.equal(db.raw.prepare(`SELECT ext FROM item_photos_detail WHERE item_id = ?`).get(item.id).ext, 'jpg');
  assert.deepEqual(db.raw.prepare(`SELECT field FROM item_events WHERE item_id = ? ORDER BY id`).all(item.id).map((e) => e.field), ['created', 'photo', 'photo_back', 'photo_side', 'photo_detail']);
  // replacing keeps one row
  await put('side', JPEG);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos_side WHERE item_id = ?`).get(item.id).n, 1);
  // a side or a detail alone never puts a piece on the site
  const lone = (await (await create('ow@x.com', { ...NEW, reference: '999' })).json()).item;
  await call('ow@x.com', `/admin/api/photos/${lone.id}?side=detail`, { method: 'PUT', body: PNG });
  const after = (await (await call('ow@x.com', `/admin/api/inventory/${lone.id}`)).json()).item;
  assert.ok(after.photoDetail);
  assert.equal(after.photo, null);
  assert.equal((await call('sales@x.com', `/admin/api/photos/${item.id}?side=side`, { method: 'PUT', body: PNG })).status, 403);
});
