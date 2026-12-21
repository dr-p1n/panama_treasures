// Collectibles in D1: create, list, change, delete, the approval queue, and that nothing leaks into the jewelry counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCollectible, getCollectibleRow, listCollectibleRows, applyCollectibleChanges, deleteCollectible, freeCollectibleSlug, countCollectiblesByStatus,
  insertCollectibleDrafts, listCollectibleDraftRows, approveCollectibleDraft, closeCollectibleDraft, getCollectibleDraftRow, countJewelsByStatus,
} from '../src/lib/admin-db.js';
import { parseNewCollectible, toCollectible } from '../src/lib/collectibles.js';
import { memoryDb } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const COIN = { category: 'coin', titleEs: 'Balboa 1931', priceUsd: 800, issuerCountry: 'PA', year: '1931', material: 'Plata', weightG: 20, fineness: 900, grader: 'NGC', grade: 'MS 63', certNumber: '1001' };
const piece = (over = {}) => parseNewCollectible({ ...COIN, ...over }, 'owner').d;
const make = async (db, over = {}) => {
  const d = piece(over);
  d.slug = await freeCollectibleSlug(db, d.slug);
  return { d, ...(await createCollectible(db, { d, now: T0, actor: 'ow@x.com' })) };
};

test('a new coin gets pc-001, line collectible and kind jewelry; the next one pc-002', async () => {
  const db = memoryDb();
  const a = await make(db);
  assert.equal(a.id, 'pc-001');
  const row = await getCollectibleRow(db, 'pc-001');
  assert.deepEqual([row.kind, row.status, row.price_usd, row.year_num, row.fineness, row.grader, row.grade], ['jewelry', 'Available', 800, 1931, 900, 'NGC', 'MS 63']);
  const c = toCollectible(row);
  assert.deepEqual([c.issuerCountry, c.certNumber, c.year, c.internalCode], ['PA', '1001', '1931', null]);
  assert.equal((await make(db, { certNumber: '1002' })).id, 'pc-002');
  assert.equal((await db.prepare(`SELECT line FROM items WHERE id = 'pc-001'`).first()).line, 'collectible');
  assert.equal((await db.prepare(`SELECT COUNT(*) n FROM item_events WHERE item_id = 'pc-001' AND field = 'created'`).first()).n, 1);
});

test('several units of the same coin and grade: slugs get -2, -3; the same certificate or internal code is a conflict', async () => {
  const db = memoryDb();
  const a = await make(db, { grader: 'none', grade: '', certNumber: '' });
  const b = await make(db, { grader: 'none', grade: '', certNumber: '' });
  assert.deepEqual([a.d.slug, b.d.slug], ['coin-balboa-1931-1931', 'coin-balboa-1931-1931-2']);
  await make(db, { certNumber: '77' });
  const dup = await make(db, { certNumber: '77' });
  assert.equal(dup.conflict, 'certificate');
  await make(db, { grader: 'none', grade: '', certNumber: '', internalCode: 'M-1' });
  assert.equal((await make(db, { grader: 'none', grade: '', certNumber: '', internalCode: 'M-1' })).conflict, 'internal_code');
  assert.equal((await listCollectibleRows(db)).length, 4, 'a conflicting batch leaves no half-made piece');
  assert.equal((await db.prepare(`SELECT COUNT(*) n FROM items WHERE id NOT IN (SELECT item_id FROM collectible_specs)`).first()).n, 0);
});

test('changes: spec and price, the history, the year number, and a stale read is refused', async () => {
  const db = memoryDb();
  const { id } = await make(db);
  const row = await getCollectibleRow(db, id);
  const ch = (column, value, o, n) => ({ column, value, eventOld: o, eventNew: n });
  const ok = await applyCollectibleChanges(db, {
    id, seenUpdatedAt: row.updated_at, now: T0 + 1000, actor: 'ed@x.com', sold: null, salePlan: null,
    changes: [ch('grade', 'MS 64', 'MS 63', 'MS 64'), ch('price_usd', 900, '800', '900'), ch('year_text', 'circa 1932', '1931', 'circa 1932')],
  });
  assert.equal(ok, true);
  const after = await getCollectibleRow(db, id);
  assert.deepEqual([after.grade, after.price_usd, after.year_text, after.year_num, after.updated_at], ['MS 64', 900, 'circa 1932', 1932, T0 + 1000]);
  const events = (await db.prepare(`SELECT field FROM item_events WHERE item_id = ? AND field <> 'created' ORDER BY id`).bind(id).all()).results.map((e) => e.field);
  assert.deepEqual(events, ['grade', 'price_usd', 'year_text']);
  const stale = await applyCollectibleChanges(db, { id, seenUpdatedAt: row.updated_at, now: T0 + 2000, actor: 'x', sold: null, salePlan: null, changes: [ch('grade', 'MS 65', 'MS 64', 'MS 65')] });
  assert.equal(stale, false);
  assert.equal((await getCollectibleRow(db, id)).grade, 'MS 64');
});

test('changing the certificate to one that exists is a conflict and changes nothing', async () => {
  const db = memoryDb();
  await make(db, { certNumber: '1' });
  const { id } = await make(db, { certNumber: '2' });
  const row = await getCollectibleRow(db, id);
  const r = await applyCollectibleChanges(db, { id, seenUpdatedAt: row.updated_at, now: T0 + 5, actor: 'x', sold: null, salePlan: null, changes: [{ column: 'cert_number', value: '1', eventOld: '2', eventNew: '1' }] });
  assert.deepEqual(r, { conflict: 'certificate' });
  assert.equal((await getCollectibleRow(db, id)).cert_number, '2');
});

test('a collectible is not counted as jewelry; it has its own count', async () => {
  const db = memoryDb();
  await make(db);
  assert.deepEqual((await countJewelsByStatus(db)), []);
  assert.deepEqual((await countCollectiblesByStatus(db)).map((r) => [r.status, r.n]), [['Available', 1]]);
});

test('delete: only a piece made in the panel; the id is never reused', async () => {
  const db = memoryDb();
  const { id } = await make(db);
  const row = await getCollectibleRow(db, id);
  assert.equal(await deleteCollectible(db, { id, seenUpdatedAt: row.updated_at, now: T0 + 9, actor: 'ow@x.com' }), true);
  assert.equal(await getCollectibleRow(db, id), null);
  assert.equal((await make(db, { certNumber: '5' })).id, 'pc-002');
});

test('queue: drafts of the same coin queue with -2; approve creates the piece once; reject and withdraw close it', async () => {
  const db = memoryDb();
  const pieces = [piece({ grader: 'none', grade: '', certNumber: '' }), piece({ grader: 'none', grade: '', certNumber: '' }), piece({ titleEs: 'Medalla', category: 'medal', grader: 'none', grade: '', certNumber: '' })];
  const ids = await insertCollectibleDrafts(db, { pieces, source: 'import', batch: 'b1', label: 'Excel', actor: 'ed@x.com', now: T0 });
  assert.equal(ids.length, 3);
  const { pending } = await listCollectibleDraftRows(db);
  assert.deepEqual(pending.map((p) => p.slug), ['coin-balboa-1931-1931', 'coin-balboa-1931-1931-2', 'medal-medalla-1931']);
  assert.equal(JSON.parse(pending[0].payload).issuerCountry, 'PA');

  const draft = await getCollectibleDraftRow(db, ids[0]);
  const first = await approveCollectibleDraft(db, { draft, now: T0 + 1, actor: 'ow@x.com' });
  assert.deepEqual(first, { ok: true, itemId: 'pc-001' });
  assert.deepEqual(await approveCollectibleDraft(db, { draft, now: T0 + 2, actor: 'ow@x.com' }), { ok: false, code: 'not_pending' });
  const piece1 = await getCollectibleRow(db, 'pc-001');
  assert.deepEqual([piece1.issuer_country, piece1.weight_g, piece1.price_usd], ['PA', 20, 800]);
  assert.equal((await db.prepare(`SELECT COUNT(*) n FROM item_events WHERE item_id = 'pc-001' AND field = 'submitted_by'`).first()).n, 1);

  assert.equal(await closeCollectibleDraft(db, { id: ids[1], status: 'rejected', reason: 'foto', actor: 'ow@x.com', now: T0 + 3 }), true);
  assert.equal(await closeCollectibleDraft(db, { id: ids[1], status: 'withdrawn', actor: 'ow@x.com', now: T0 + 4 }), false);
  assert.equal((await listCollectibleDraftRows(db)).pending.length, 1);
});

test('approving a draft whose certificate was taken meanwhile reports it and leaves the draft pending', async () => {
  const db = memoryDb();
  const [id] = await insertCollectibleDrafts(db, { pieces: [piece({ certNumber: '9' })], source: 'manual', batch: '', label: '', actor: 'ed@x.com', now: T0 });
  await make(db, { certNumber: '9', titleEs: 'Otra' });
  const r = await approveCollectibleDraft(db, { draft: await getCollectibleDraftRow(db, id), now: T0 + 1, actor: 'ow@x.com' });
  assert.deepEqual(r, { ok: false, code: 'certificate' });
  assert.equal((await getCollectibleDraftRow(db, id)).status, 'pending');
});
