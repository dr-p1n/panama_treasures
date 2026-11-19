import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { dayOf, parsePipeline, validDay } from '../src/lib/pipeline.js';
import { bucketOf, daysBetween, group, relative, toEntries } from '../public/admin/pipeline-format.js';
import { memoryDb } from './helpers.mjs';

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fixture = () => {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  return db;
};

test('parsePipeline: kind and a title of 2+ characters are required; link must be https; the day must be real; unknown keys are refused', () => {
  assert.deepEqual(parsePipeline({ kind: 'video', title: ' Video de la tienda ' }).d, { kind: 'video', title: 'Video de la tienda', notes: '', link: '', dueOn: null, status: 'planned' });
  assert.equal(parsePipeline({ kind: 'video', title: 'x' }).err.fields.title, 'invalid');
  assert.equal(parsePipeline({ kind: 'film', title: 'Algo' }).err.fields.kind, 'invalid');
  assert.equal(parsePipeline({ kind: 'video', title: 'Algo', link: 'http://x.com/a' }).err.fields.link, 'invalid');
  assert.equal(parsePipeline({ kind: 'video', title: 'Algo', link: 'javascript:alert(1)' }).err.fields.link, 'invalid');
  assert.equal(parsePipeline({ kind: 'video', title: 'Algo', link: 'https://youtu.be/abc' }).d.link, 'https://youtu.be/abc');
  assert.equal(parsePipeline({ kind: 'video', title: 'Algo', dueOn: '2026-02-31' }).err.fields.dueOn, 'invalid');
  assert.equal(parsePipeline({ kind: 'video', title: 'Algo', dueOn: '2026-12-08' }).d.dueOn, '2026-12-08');
  assert.equal(parsePipeline({ kind: 'video', title: 'Algo', extra: 1 }).err.fields.extra, 'unknown');
  assert.equal(parsePipeline({ kind: 'video', title: '<b>Hola</b> mundo' }).d.title, 'Hola mundo'); // tags stripped
  assert.deepEqual(parsePipeline({ status: 'ready' }, { partial: true }).d, { status: 'ready' });
  assert.equal(parsePipeline({}, { partial: true }).err.fields.body, 'empty');
  assert.equal(parsePipeline({ dueOn: '' }, { partial: true }).d.dueOn, null);
  assert.equal(validDay('2026-11-27'), true);
  assert.equal(validDay('27/11/2026'), false);
});

test('dayOf is the Panama calendar day (UTC-5): 23:30 on the 26th there is already the 27th in UTC', () => {
  assert.equal(dayOf(Date.UTC(2026, 10, 27, 4, 59)), '2026-11-26');
  assert.equal(dayOf(Date.UTC(2026, 10, 27, 5, 0)), '2026-11-27');
  assert.equal(dayOf(null), null);
});

test('owner and editor use Próximamente; sales never do; both see the tab', async () => {
  const db = fixture();
  assert.equal((await call(db, 'sales@x.com', '/admin/api/pipeline')).status, 403);
  assert.equal((await send(db, 'sales@x.com', 'POST', '/admin/api/pipeline', { kind: 'video', title: 'Video' })).status, 403);
  for (const who of ['boss@x.com', 'ed@x.com']) {
    assert.equal((await call(db, who, '/admin/api/pipeline')).status, 200);
    assert.ok((await (await call(db, who, '/admin/api/me')).json()).tabs.includes('pipeline'));
  }
  assert.ok(!(await (await call(db, 'sales@x.com', '/admin/api/me')).json()).tabs.includes('pipeline'));
});

test('create, change and remove an entry; bad input is a 400 and an unknown id a 404', async () => {
  const db = fixture();
  const made = await send(db, 'ed@x.com', 'POST', '/admin/api/pipeline', { kind: 'video', title: 'Video de la tienda', dueOn: '2026-12-01', link: 'https://youtu.be/x' });
  assert.equal(made.status, 201);
  const { item } = await made.json();
  assert.equal(item.status, 'planned');
  assert.equal(item.createdBy, 'ed@x.com');
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/pipeline', { kind: 'video', title: '' })).status, 400);
  const patched = await send(db, 'boss@x.com', 'PATCH', `/admin/api/pipeline/${item.id}`, { status: 'published' });
  assert.equal((await patched.json()).item.status, 'published');
  assert.equal((await send(db, 'boss@x.com', 'PATCH', '/admin/api/pipeline/999', { status: 'ready' })).status, 404);
  assert.equal((await send(db, 'boss@x.com', 'PATCH', `/admin/api/pipeline/${item.id}`, { status: 'weird' })).status, 400);
  assert.equal((await call(db, 'ed@x.com', `/admin/api/pipeline/${item.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call(db, 'ed@x.com', `/admin/api/pipeline/${item.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/pipeline')).status, 200);
});

test('writes need the admin header (CSRF), like every other admin write', async () => {
  const db = fixture();
  const res = await worker.fetch(new Request('http://localhost:8788/admin/api/pipeline', { method: 'POST', headers: { 'X-Dev-Email': 'boss@x.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'video', title: 'Video' }) }), { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db });
  assert.equal(res.status, 403);
});

test('the list reads campaigns (not archived, not ended) and pending queue batches, and writes nothing to them', async () => {
  const db = fixture();
  await send(db, 'ed@x.com', 'POST', '/admin/api/campaigns', { slug: 'black-friday', titleEs: 'Black Friday', titleEn: 'Black Friday' });
  await send(db, 'ed@x.com', 'POST', '/admin/api/campaigns', { slug: 'viejita', titleEs: 'Vieja', titleEn: 'Old' });
  db.raw.exec(`UPDATE campaigns SET status = 'archived' WHERE slug = 'viejita'`);
  db.raw.exec(`INSERT INTO catalog_drafts (status, source, batch, batch_label, slug, brand, model, movement, price_usd, submitted_by, submitted_at)
    VALUES ('pending','import','imp-1','junio.xlsx','a-b','A','B','Automatic',100,'ed@x.com',1), ('pending','import','imp-1','junio.xlsx','a-c','A','C','Automatic',100,'ed@x.com',2),
           ('pending','manual','','','m-1','M','One','Quartz',50,'ed@x.com',3), ('approved','import','imp-0','viejo.csv','z-z','Z','Z','Quartz',50,'ed@x.com',0)`);
  const before = db.raw.prepare('SELECT COUNT(*) n FROM items').get().n;
  const out = await (await call(db, 'ed@x.com', '/admin/api/pipeline')).json();
  assert.equal(out.today, dayOf(out.now));
  assert.deepEqual(out.campaigns.map((c) => [c.title, c.phase]), [['Black Friday', 'draft']]);
  assert.deepEqual(out.batches.map((b) => [b.label, b.source, b.count]), [['junio.xlsx', 'import', 2], ['', 'manual', 1]]);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM items').get().n, before);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM catalog_drafts WHERE status = 'pending'`).get().n, 3);
});

test('buckets: queue first, live campaigns, then late / 7 days / 30 days / later / undated, published last', () => {
  const today = '2026-11-19';
  const data = {
    campaigns: [
      { id: 'cmp-001', title: 'Black Friday', phase: 'upcoming', startsOn: '2026-11-27', endsOn: '2026-11-30', pieceCount: 4 },
      { id: 'cmp-002', title: 'En vivo', phase: 'live', startsOn: '2026-11-10', endsOn: '2026-11-25', pieceCount: 1 },
      { id: 'cmp-003', title: 'Madres', phase: 'draft', startsOn: '2026-12-08', endsOn: null, pieceCount: 0 },
    ],
    batches: [{ label: 'junio.xlsx', source: 'import', count: 12, since: 1 }],
    items: [
      { id: 1, kind: 'video', title: 'Video tarde', dueOn: '2026-11-15', status: 'planned', notes: '', link: '' },
      { id: 2, kind: 'catalog', title: 'Catálogo sin fecha', dueOn: null, status: 'planned', notes: '', link: '' },
      { id: 3, kind: 'video', title: 'Video hecho', dueOn: '2026-11-01', status: 'published', notes: '', link: '' },
      { id: 5, kind: 'video', title: 'Video de la semana', dueOn: '2026-11-22', status: 'ready', notes: '', link: '' },
      { id: 4, kind: 'video', title: 'Video lejano', dueOn: '2027-03-01', status: 'ready', notes: '', link: '' },
    ],
  };
  const ids = group(toEntries(data), today).map((g) => [g.id, g.entries.map((e) => e.title)]);
  assert.deepEqual(ids, [
    ['queue', ['junio.xlsx']],
    ['live', ['En vivo']],
    ['late', ['Video tarde']],
    ['week', ['Video de la semana']],
    ['month', ['Black Friday', 'Madres']],
    ['later', ['Video lejano']],
    ['undated', ['Catálogo sin fecha']],
    ['done', ['Video hecho']],
  ]);
  assert.equal(bucketOf({ source: 'manual', day: '2026-11-19', status: 'planned' }, today), 'week'); // today counts as this week, not late
  assert.equal(daysBetween('2026-11-19', '2026-11-27'), 8);
  assert.equal(relative('2026-11-20', today), 'mañana');
  assert.equal(relative('2026-11-15', today), 'hace 4 días');
});
