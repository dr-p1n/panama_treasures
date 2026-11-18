import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { COLLECTIONS, parseContentPatch, changedFields, isTextField, recordLabel } from '../src/lib/content.js';
import { MODULES } from '../../scripts/content-modules.mjs';
import { memoryDb, seedContent } from './helpers.mjs';

const T0 = 1_700_000_000_000;

test('the admin\'s collections match the pipeline\'s managed exports (drift fails here)', () => {
  const pipeline = MODULES.flatMap((m) => m.exports.map((e) => `${m.file}/${e.name}/${e.kind}`)).sort();
  assert.deepEqual(COLLECTIONS.map((c) => `${c.file}/${c.name}/${c.kind}`).sort(), pipeline);
  for (const c of COLLECTIONS) assert.ok(c.label);
});

test('only xxxEs / xxxEn fields are copy; labels fall back to the key', () => {
  for (const f of ['titleEs', 'answerEn', 'bodyEs', 'excerptEn']) assert.equal(isTextField(f), true, f);
  for (const f of ['id', 'slug', 'tag', 'date', 'tab', 'position']) assert.equal(isTextField(f), false, f);
  assert.equal(recordLabel({ questionEs: '¿Hola?' }, 'faq-01'), '¿Hola?');
  assert.equal(recordLabel({ titleEs: 'T', questionEs: 'Q' }, 'k'), 'T');
  assert.equal(recordLabel({}, 'faq-09'), 'faq-09');
});

const rec = { id: 'x', tag: 'Education', titleEs: 'A', titleEn: 'B', bodyEs: ['1', '2'], bodyEn: ['1', '2'], n: 5 };

test('parseContentPatch: valid text and paragraph changes are cleaned', () => {
  const p = parseContentPatch(rec, { data: { titleEn: '  <b>New</b> title ', bodyEs: ['uno', '  ', 'dos <i>x</i>'] } });
  assert.deepEqual(p.d, { titleEn: 'New title', bodyEs: ['uno', 'dos x'] });
  assert.equal(p.expectedUpdatedAt, null);
  assert.equal(parseContentPatch(rec, { data: { titleEs: 'A' }, expectedUpdatedAt: 7 }).expectedUpdatedAt, 7);
});

test('parseContentPatch: structure, unknown fields, wrong types and sizes are 400 and name the field', () => {
  const fields = (data, extra) => parseContentPatch(rec, { data, ...extra }).err?.fields;
  assert.deepEqual(fields({ id: 'y' }), { id: 'forbidden' });
  assert.deepEqual(fields({ tag: 'T' }), { tag: 'forbidden' });
  assert.deepEqual(fields({ n: 6 }), { n: 'forbidden' });
  assert.deepEqual(fields({ nope: 'x' }), { nope: 'unknown' });
  assert.deepEqual(fields({ titleEs: 5 }), { titleEs: 'invalid' });
  assert.deepEqual(fields({ titleEs: ['a'] }), { titleEs: 'invalid' });
  assert.deepEqual(fields({ bodyEs: 'one string' }), { bodyEs: 'invalid' });
  assert.deepEqual(fields({ bodyEs: ['a', 3] }), { bodyEs: 'invalid' });
  assert.deepEqual(fields({ bodyEs: Array(31).fill('p') }), { bodyEs: 'too_many' });
  assert.deepEqual(fields({ titleEs: 'x'.repeat(8001) }), { titleEs: 'too_long' });
  assert.deepEqual(fields({}), { body: 'empty' });
  assert.deepEqual(fields({ titleEs: 'x' }, { expectedUpdatedAt: 'soon' }), { expectedUpdatedAt: 'invalid' });
  assert.equal(parseContentPatch(rec, null).err.status, 400);
  assert.equal(parseContentPatch(rec, { data: [] }).err.status, 400);
  assert.equal(parseContentPatch(rec, { titleEs: 'flat, not under data' }).err.status, 400);
});

test('changedFields drops no-ops, including identical paragraph arrays', () => {
  const d = { titleEs: 'A', titleEn: 'C', bodyEs: ['1', '2'], bodyEn: ['1', 'changed'] };
  assert.deepEqual(changedFields(rec, d).map((c) => c.field), ['titleEn', 'bodyEn']);
});

// ── API ──
const call = (db, email, path, init = {}, extra = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, ...extra },
);
const patch = (db, email, ref, body) => call(db, email, `/admin/api/content/${ref}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
function fixture() {
  const db = memoryDb();
  seedContent(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('ed@x.com','editor'), ('sales@x.com','sales')`);
  return db;
}
const rowOf = (db, key) => JSON.parse(db.raw.prepare('SELECT data FROM content_records WHERE key = ?').get(key).data);
const meta = (db, k) => db.raw.prepare('SELECT value FROM meta WHERE key = ?').get(k)?.value;
const events = (db) => db.raw.prepare('SELECT key, field, old_value, new_value, actor FROM content_events ORDER BY id').all().map((r) => ({ ...r }));

test('GET /content lists every collection in order, with labels and warning counts, and no record bodies', async () => {
  const db = fixture();
  const out = await (await call(db, 'ed@x.com', '/admin/api/content')).json();
  assert.deepEqual(out.collections.map((c) => c.name), COLLECTIONS.map((c) => c.name));
  const faqs = out.collections.find((c) => c.name === 'FAQS');
  assert.deepEqual(faqs.records.map((r) => [r.key, r.label, r.warnings]), [['faq-01', '¿Dónde está la tienda?', 0], ['faq-02', '¿Cuál es el horario?', 0]]);
  const about = out.collections.find((c) => c.name === 'COMMITMENTS');
  assert.equal(about.records[0].warnings > 0, true); // "Garantizamos…" is flagged
  assert.equal(JSON.stringify(out).includes('Garantizamos'), false); // list carries labels, not copy
  assert.equal(out.collections.find((c) => c.name === 'BUY_STEPS').records.length, 0);
  assert.ok('unpublished' in out.publish);
});

test('GET /content/:file/:export/:key returns the record, its warnings and its history; unknown refs are 404', async () => {
  const db = fixture();
  const res = await call(db, 'ed@x.com', '/admin/api/content/about/COMMITMENTS/verified');
  const { record, events: ev } = await res.json();
  assert.equal(record.data.titleEn, 'Verified pieces');
  assert.deepEqual([...new Set(record.warnings.map((w) => w.code))], ['guarantee_claim']);
  assert.deepEqual(ev, []);
  for (const path of ['/admin/api/content/about/COMMITMENTS/nope', '/admin/api/content/nope/FAQS/faq-01', '/admin/api/content/faqs/NOPE/faq-01', '/admin/api/content/faqs/FAQS/Faq_01', '/admin/api/content/faqs/FAQS/%27%20OR%201=1']) {
    assert.equal((await call(db, 'ed@x.com', path)).status, 404, path);
  }
});

test('PATCH: a text edit saves, logs one event with old and new, bumps last_change_at, keeps field order', async () => {
  const db = fixture();
  const res = await patch(db, 'ed@x.com', 'faqs/FAQS/faq-02', { data: { answerEn: 'Monday to Friday, 10:00 to 17:00.' }, expectedUpdatedAt: T0 });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.changed, ['answerEn']);
  assert.ok(out.record.updatedAt > T0);
  assert.deepEqual(Object.keys(rowOf(db, 'faq-02')), ['questionEs', 'questionEn', 'answerEs', 'answerEn']);
  assert.deepEqual(events(db), [{ key: 'faq-02', field: 'answerEn', old_value: '"Monday to Friday."', new_value: '"Monday to Friday, 10:00 to 17:00."', actor: 'ed@x.com' }]);
  assert.equal(meta(db, 'last_change_at'), String(out.record.updatedAt));
  const hist = await (await call(db, 'ed@x.com', '/admin/api/content/faqs/FAQS/faq-02')).json();
  assert.equal(hist.events[0].new, 'Monday to Friday, 10:00 to 17:00.');
});

test('PATCH: paragraph arrays can change length; the missing-half and mismatch warnings come back', async () => {
  const db = fixture();
  const out = await (await patch(db, 'ed@x.com', 'articles/ARTICLES/why-in-house', { data: { bodyEs: ['Uno.', 'Dos.', 'Tres.'] } })).json();
  assert.deepEqual(rowOf(db, 'why-in-house').bodyEs, ['Uno.', 'Dos.', 'Tres.']);
  assert.ok(out.record.warnings.some((w) => w.code === 'paragraph_mismatch'));
  const half = await (await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: '' } })).json();
  assert.ok(half.record.warnings.some((w) => w.code === 'missing_half' && w.field === 'answer')); // saved, and warned: never blocking
  assert.equal(rowOf(db, 'faq-01').answerEn, '');
});

test('PATCH: structure and unknown fields are 400 and nothing is written', async () => {
  const db = fixture();
  for (const data of [{ slug: 'hijack' }, { id: 'y' }, { tag: 'T' }, { date: '2030-01-01' }, { tab: 'news' }, { nope: 'x' }]) {
    const res = await patch(db, 'ed@x.com', 'articles/ARTICLES/why-in-house', { data });
    assert.equal(res.status, 400, JSON.stringify(data));
  }
  assert.equal(rowOf(db, 'why-in-house').slug, 'why-in-house');
  assert.deepEqual(events(db), []);
  assert.equal(meta(db, 'last_change_at'), String(T0));
});

test('PATCH: a no-op writes nothing; HTML is stripped; SQL-looking text is stored as text', async () => {
  const db = fixture();
  const same = await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEs: 'En San Francisco.' } });
  assert.deepEqual((await same.json()).changed, []);
  assert.deepEqual(events(db), []);
  await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEs: '<script>alert(1)</script>Hola' } });
  assert.equal(rowOf(db, 'faq-01').answerEs, 'alert(1)Hola');
  await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: "x'); DROP TABLE content_records; --" } });
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM content_records').get().n, 5);
});

test('PATCH: stale expectedUpdatedAt is 409 with the current record; a race between read and write is refused whole', async () => {
  const db = fixture();
  await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: 'first' } });
  const stale = await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: 'second' }, expectedUpdatedAt: T0 });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).record.data.answerEn, 'first');

  const racing = fixture();
  const real = racing.batch;
  racing.batch = async (stmts) => {
    racing.raw.prepare("UPDATE content_records SET updated_at = updated_at + 5, data = json_set(data, '$.answerEn', 'theirs') WHERE key = 'faq-01'").run();
    return real(stmts);
  };
  const res = await patch(racing, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: 'mine' } });
  assert.equal(res.status, 409);
  assert.equal(rowOf(racing, 'faq-01').answerEn, 'theirs');
  assert.deepEqual(events(racing), []);
  assert.equal(meta(racing, 'last_change_at'), String(T0));
});

test('roles: sales cannot read or write copy; editors and owners can', async () => {
  const db = fixture();
  assert.equal((await call(db, 'sales@x.com', '/admin/api/content')).status, 403);
  assert.equal((await patch(db, 'sales@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: 'x' } })).status, 403);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/content')).status, 200);
  assert.equal((await patch(db, 'ed@x.com', 'faqs/FAQS/faq-01', { data: { answerEn: 'x' } })).status, 200);
});

test('content PATCH needs JSON and the CSRF header', async () => {
  const db = fixture();
  const wrongType = await call(db, 'ed@x.com', '/admin/api/content/faqs/FAQS/faq-01', { method: 'PATCH', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
  const noCsrf = await worker.fetch(new Request('http://localhost:8788/admin/api/content/faqs/FAQS/faq-01', { method: 'PATCH', headers: { 'X-Dev-Email': 'ed@x.com', 'Content-Type': 'application/json' }, body: '{}' }), { DEV_ADMIN_EMAIL: 'o@localhost', DB: db });
  assert.equal(noCsrf.status, 403);
});
