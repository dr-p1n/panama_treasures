// Jewelry and gems copied into the private (VIP) menu: one by one, in bulk, and "al aprobar". A COPY: the piece stays in the inventory.
// Real SQLite behind the real Worker. The menu rows stay in vip_entries, never in items.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { jewelToEntry, vipRef } from '../src/lib/vip.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const post = (email, path, body) => call(email, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const row = (n, over = {}) => ({ category: 'ring', titleEs: `Anillo ${n}`, reference: `J-${n}`, material: 'Oro 18k', weightG: '3,2', stones: 'Diamante 0.50 ct', priceUsd: 1000 + n, hasBox: true, hasCertificate: false, ...over });
  // Two rings and a gem, approved by an owner: pj-001, pj-002, pg-001.
  const approveAll = async (extra = {}) => {
    const made = await (await post('ow@x.com', '/admin/api/jewelry-drafts', { source: 'import', batchLabel: 'joyas.csv', rows: [row(1), row(2), { category: 'gem', titleEs: 'Esmeralda suelta', reference: 'G-1', priceUsd: 3800 }] })).json();
    return post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: made.created.map((c) => c.id), ...extra });
  };
  const menu = () => db.raw.prepare(`SELECT reference, item_kind, title_es, body_es, price_usd, active FROM vip_entries ORDER BY id`).all().map((r) => ({ ...r }));
  return { db, call, post, approveAll, menu };
}

test('jewelToEntry: a piece becomes a menu piece with its code, kind and data; no price is copied; a sold-out title is required', () => {
  const j = { id: 'pg-007', kind: 'gem', status: 'Available', priceUsd: 3800, titleEs: 'Esmeralda suelta', titleEn: '', material: '', stones: 'Esmeralda 1 ct', weightG: 0.2, hasBox: false, hasCertificate: true, photo: { url: 'https://media.panamatreasures.com/jewelry/pg-007-abc.jpg' } };
  const d = jewelToEntry(j);
  assert.equal(d.reference, 'PG-007');
  assert.equal(vipRef('pj-001'), 'PJ-001');
  assert.equal(d.itemKind, 'gem');
  assert.equal(d.kind, 'piece');
  assert.equal(d.priceUsd, null);
  assert.equal(d.hasPapers, 1);
  assert.equal(d.image, 'https://media.panamatreasures.com/jewelry/pg-007-abc.jpg');
  assert.equal(d.bodyEs, 'Esmeralda 1 ct · 0.2 g');
  assert.equal(jewelToEntry({ ...j, kind: 'jewelry', titleEs: '' }).err.fields.titleEs, 'required');
  assert.equal(jewelToEntry({ ...j, photo: null }).image, '');
});

test('POST /vip/from-jewelry: owner and editor only; one piece, several, or all; pressing twice never duplicates', async () => {
  const { post, call, approveAll, menu } = fixture();
  assert.equal((await approveAll()).status, 200);
  assert.equal((await post('sales@x.com', '/admin/api/vip/from-jewelry', { all: true })).status, 403);
  assert.equal((await call('sales@x.com', '/admin/api/vip/from-jewelry')).status, 403);
  assert.deepEqual(menu(), [], 'nothing is copied by approving without the flag');

  const one = await (await post('ed@x.com', '/admin/api/vip/from-jewelry', { ids: ['pj-001'] })).json();
  assert.deepEqual(one, { added: ['PJ-001'], existing: [], skipped: [] });
  const again = await (await post('ed@x.com', '/admin/api/vip/from-jewelry', { ids: ['pj-001', 'pj-002'] })).json();
  assert.deepEqual(again, { added: ['PJ-002'], existing: ['PJ-001'], skipped: [] });
  const all = await (await post('ow@x.com', '/admin/api/vip/from-jewelry', { all: true })).json();
  assert.deepEqual(all, { added: ['PG-001'], existing: ['PJ-001', 'PJ-002'], skipped: [] });

  const rows = menu();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => [r.reference, r.item_kind, r.price_usd, r.active]), [['PJ-001', 'jewelry', null, 1], ['PJ-002', 'jewelry', null, 1], ['PG-001', 'gem', null, 1]]);
  assert.equal(rows[0].title_es, 'Anillo 1');
  const refs = await (await call('ed@x.com', '/admin/api/vip/from-jewelry')).json();
  assert.deepEqual(refs.refs.sort(), ['PG-001', 'PJ-001', 'PJ-002']);
});

test('from-jewelry: bad bodies are refused; a sold piece is skipped; the piece stays in the inventory unchanged', async () => {
  const { post, db, approveAll, menu } = fixture();
  await approveAll();
  for (const bad of [{}, { ids: [] }, { ids: ['pj-001', 5] }, { ids: ['w-001'] }, { ids: 'pj-001' }, { all: 'yes' }]) {
    assert.equal((await post('ow@x.com', '/admin/api/vip/from-jewelry', bad)).status, 400, JSON.stringify(bad));
  }
  db.raw.exec(`UPDATE items SET status = 'Sold' WHERE id = 'pj-002'`);
  const out = await (await post('ow@x.com', '/admin/api/vip/from-jewelry', { ids: ['pj-001', 'pj-002', 'pj-999'] })).json();
  assert.deepEqual(out, { added: ['PJ-001'], existing: [], skipped: ['PJ-002'] });
  assert.equal(menu().length, 1);
  const item = db.raw.prepare(`SELECT status, price_usd FROM items WHERE id = 'pj-001'`).get();
  assert.deepEqual({ ...item }, { status: 'Available', price_usd: 1001 }, 'the inventory row is untouched');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM items WHERE id GLOB 'PJ-*'`).get().n, 0, 'the menu copy is never an items row');
});

test('approve with addToVip: the pieces just approved are copied; without it nothing is; an editor cannot approve at all', async () => {
  const { post, approveAll, menu } = fixture();
  const out = await (await approveAll({ addToVip: true })).json();
  assert.equal(out.approved.length, 3);
  assert.deepEqual({ ...out.vip, added: [...out.vip.added].sort() }, { added: ['PG-001', 'PJ-001', 'PJ-002'], existing: [], skipped: [] });
  assert.deepEqual(menu().map((r) => r.reference).sort(), ['PG-001', 'PJ-001', 'PJ-002']);
  assert.equal((await post('ed@x.com', '/admin/api/jewelry-drafts/approve', { ids: [1], addToVip: true })).status, 403);
});
