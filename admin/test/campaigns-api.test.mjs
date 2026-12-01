import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor')`);
  return db;
}
const events = (db, id) => db.raw.prepare('SELECT field, old_value, new_value, actor FROM campaign_events WHERE campaign_id = ? ORDER BY id').all(id).map((r) => ({ ...r }));
const create = async (db, body = { slug: 'black-friday', titleEs: 'Black Friday', titleEn: 'Black Friday' }, who = 'ed@x.com') => (await send(db, who, 'POST', '/admin/api/campaigns', body));

test('sales cannot see or touch campaigns; an editor can', async () => {
  const db = fixture();
  assert.equal((await call(db, 'sales@x.com', '/admin/api/campaigns')).status, 403);
  assert.equal((await send(db, 'sales@x.com', 'POST', '/admin/api/campaigns', { slug: 'abc', titleEs: 'x' })).status, 403);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns')).status, 200);
  const me = await (await call(db, 'ed@x.com', '/admin/api/me')).json();
  assert.ok(me.tabs.includes('campaigns'));
});

test('create: ids are cmp-001, cmp-002 in order; the slug is unique; an event and last_change_at are written', async () => {
  const db = fixture();
  const a = await create(db);
  assert.equal(a.status, 201);
  const A = await a.json();
  assert.equal(A.campaign.id, 'cmp-001');
  assert.equal(A.campaign.status, 'draft');
  assert.equal(A.phase, 'draft');
  assert.ok(A.warnings.some((w) => w.code === 'no_pieces'));
  const dup = await create(db);
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).error, 'slug_taken');
  const b = await (await create(db, { slug: 'cyber-monday', titleEs: 'Cyber Monday' })).json();
  assert.equal(b.campaign.id, 'cmp-002');
  assert.deepEqual(events(db, 'cmp-001'), [{ field: 'created', old_value: null, new_value: '"black-friday"', actor: 'ed@x.com' }]);
  assert.ok(Number(db.raw.prepare(`SELECT value FROM meta WHERE key='last_change_at'`).get().value) > T0);
  const list = await (await call(db, 'ed@x.com', '/admin/api/campaigns')).json();
  assert.deepEqual(list.campaigns.map((c) => c.id), ['cmp-002', 'cmp-001']);
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/campaigns', { slug: 'Mal Slug', titleEs: 'x' })).status, 400);
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/campaigns', { slug: 'ok-slug' })).status, 400);
});

test('patch: changes are logged per field, a no-op is not, a stale screen is a 409, the slug is immutable', async () => {
  const db = fixture();
  const { campaign } = await (await create(db)).json();
  const r = await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', {
    introEs: ['Piezas seleccionadas.'], introEn: ['Selected pieces.'], startsAt: '2026-11-27T00:00', endsAt: '2026-11-30T23:59', expectedUpdatedAt: campaign.updatedAt,
  });
  assert.equal(r.status, 200);
  const R = await r.json();
  assert.deepEqual(R.changed.sort(), ['endsAt', 'introEn', 'introEs', 'startsAt']);
  assert.equal(R.campaign.startsAt, Date.UTC(2026, 10, 27, 5, 0));
  assert.deepEqual(events(db, 'cmp-001').map((e) => e.field).sort(), ['created', 'endsAt', 'introEn', 'introEs', 'startsAt']);

  const noop = await (await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', { introEs: ['Piezas seleccionadas.'] })).json();
  assert.deepEqual(noop.changed, []);
  const stale = await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', { titleEn: 'BF', expectedUpdatedAt: campaign.updatedAt });
  assert.equal(stale.status, 409);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', { slug: 'otro' })).status, 400);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', { status: 'live' })).status, 400);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-009', { titleEn: 'x' })).status, 404);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/not-an-id', { titleEn: 'x' })).status, 404);
});

test('pieces: replaced in order with prices, warnings come from the real catalog, unknown pieces are refused', async () => {
  const db = fixture();
  const { campaign } = await (await create(db)).json();
  const body = (items, extra = {}) => ({ items, ...extra });
  const bad = await send(db, 'ed@x.com', 'PUT', '/admin/api/campaigns/cmp-001/items', body([{ itemId: 'pt-777' }]));
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).fields, { 'pt-777': 'unknown_item' });

  const ok = await send(db, 'ed@x.com', 'PUT', '/admin/api/campaigns/cmp-001/items', body([
    { itemId: 'pt-002', priceUsd: 2900, wasPriceUsd: 3200 }, // a real sale
    { itemId: 'pt-001', priceUsd: 9500 },                    // above the catalog price
    { itemId: 'pt-003' },                                    // sold
    { itemId: 'pt-005', priceUsd: 10 },                      // not on the site (price out of range)
  ], { expectedUpdatedAt: campaign.updatedAt }));
  assert.equal(ok.status, 200);
  const O = await ok.json();
  assert.deepEqual(O.items.map((i) => i.itemId), ['pt-002', 'pt-001', 'pt-003', 'pt-005']);
  assert.equal(O.items[0].label, 'Omega Seamaster');
  assert.equal(O.items[0].catalogPriceUsd, 3200);
  const codes = O.warnings.map((w) => w.code);
  for (const c of ['was_price_unverified', 'price_above_catalog', 'piece_sold', 'piece_off_site']) assert.ok(codes.includes(c), c);
  assert.deepEqual(events(db, 'cmp-001').map((e) => e.field), ['created', 'pieces']);

  // Same list again: nothing changes, no event. A stale screen is a 409.
  const same = await (await send(db, 'ed@x.com', 'PUT', '/admin/api/campaigns/cmp-001/items', body(O.items.map(({ itemId, priceUsd, wasPriceUsd }) => ({ itemId, priceUsd, wasPriceUsd }))))).json();
  assert.deepEqual(same.changed, []);
  assert.equal(events(db, 'cmp-001').length, 2);
  assert.equal((await send(db, 'ed@x.com', 'PUT', '/admin/api/campaigns/cmp-001/items', body([], { expectedUpdatedAt: campaign.updatedAt }))).status, 409);
  const cleared = await (await send(db, 'ed@x.com', 'PUT', '/admin/api/campaigns/cmp-001/items', body([]))).json();
  assert.deepEqual(cleared.items, []);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM campaign_items').get().n, 0);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001/items')).status, 405);
});

test('GET one returns the campaign, its pieces, warnings and history; copy warnings use the shared lint', async () => {
  const db = fixture();
  await create(db, { slug: 'black-friday', titleEs: 'Black Friday', titleEn: 'Black Friday', introEs: ['Los mejores precios.'], introEn: [] });
  const r = await (await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001')).json();
  assert.equal(r.campaign.slug, 'black-friday');
  assert.ok(r.warnings.some((w) => w.code === 'hype'));
  assert.ok(r.warnings.some((w) => w.code === 'missing_half'));
  assert.equal(r.events[0].field, 'created');
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-404')).status, 404);
});

test('saving the registration form settings persists them, logs one event per field, and refuses a non-boolean flag', async () => {
  const db = fixture();
  const A = await (await create(db)).json();
  assert.equal(A.campaign.formEnabled, false);
  const bad = await send(db, 'ed@x.com', 'PATCH', `/admin/api/campaigns/${A.campaign.id}`, { formEnabled: 'yes' });
  assert.equal(bad.status, 400);
  const res = await send(db, 'ed@x.com', 'PATCH', `/admin/api/campaigns/${A.campaign.id}`, { formEnabled: true, formAskEmail: true, formHeadingEs: 'Regístrese', formExtra: 1 });
  assert.equal(res.status, 400); // an unknown field is refused as a whole
  const ok = await send(db, 'ed@x.com', 'PATCH', `/admin/api/campaigns/${A.campaign.id}`, { formEnabled: true, formAskEmail: true, formHeadingEs: 'Regístrese', expectedUpdatedAt: A.campaign.updatedAt });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.campaign.formEnabled, true);
  assert.equal(body.campaign.formAskEmail, true);
  assert.equal(body.campaign.formAskMessage, false);
  assert.equal(body.campaign.formHeadingEs, 'Regístrese');
  assert.deepEqual(body.changed.sort(), ['formAskEmail', 'formEnabled', 'formHeadingEs']);
  assert.ok(body.warnings.some((w) => w.code === 'form_no_thanks'));
  assert.deepEqual(events(db, A.campaign.id).slice(1).map((e) => e.field).sort(), ['formAskEmail', 'formEnabled', 'formHeadingEs']);
  const row = db.raw.prepare('SELECT form_enabled, form_ask_email, form_ask_message FROM campaigns WHERE id = ?').get(A.campaign.id);
  assert.deepEqual({ ...row }, { form_enabled: 1, form_ask_email: 1, form_ask_message: 0 });
});

test('delete: only a draft that never was "Lista" and has no registrations; the id is never handed out twice', async () => {
  const db = fixture();
  await create(db); // cmp-001
  await create(db, { slug: 'cyber-monday', titleEs: 'Cyber Monday' }); // cmp-002
  const del = (id, body = { confirm: id }) => send(db, 'ed@x.com', 'DELETE', `/admin/api/campaigns/${id}`, body);
  const one = await (await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-002')).json();
  assert.equal(one.deletable, true);
  assert.equal((await send(db, 'sales@x.com', 'DELETE', '/admin/api/campaigns/cmp-002', { confirm: 'cmp-002' })).status, 403);
  assert.equal((await del('cmp-002', {})).status, 400); // the id must be repeated
  assert.equal((await del('cmp-009')).status, 404);
  // pieces and prices of the draft go with it
  await send(db, 'ed@x.com', 'PUT', '/admin/api/campaigns/cmp-002/items', { items: [{ itemId: 'pt-001' }] });
  const ok = await del('cmp-002');
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { deleted: 'cmp-002' });
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaigns WHERE id = 'cmp-002'`).get().n, 0);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaign_items WHERE campaign_id = 'cmp-002'`).get().n, 0);
  assert.deepEqual(events(db, 'cmp-002').map((e) => [e.field, e.old_value]).slice(-1), [['deleted', '"cyber-monday"']]); // the history stays
  assert.equal((await del('cmp-002')).status, 404);
  // the next campaign does not take the deleted id (its history would otherwise be mixed in)
  const again = await (await create(db, { slug: 'otra', titleEs: 'Otra' })).json();
  assert.equal(again.campaign.id, 'cmp-003');
  assert.deepEqual(events(db, 'cmp-003').map((e) => e.field), ['created']);
});

test('delete is refused for a campaign that was ever "Lista", for an archived one and for one with registrations', async () => {
  const db = fixture();
  const { campaign } = await (await create(db)).json(); // cmp-001
  const patch = (id, b) => send(db, 'ed@x.com', 'PATCH', `/admin/api/campaigns/${id}`, b);
  const del = (id) => send(db, 'ed@x.com', 'DELETE', `/admin/api/campaigns/${id}`, { confirm: id });
  // ready, then back to draft: the history says it could have been published
  const ready = await (await patch('cmp-001', { status: 'ready', expectedUpdatedAt: campaign.updatedAt })).json();
  const back = await (await patch('cmp-001', { status: 'draft', expectedUpdatedAt: ready.campaign.updatedAt })).json();
  assert.equal(back.deletable, false);
  let r = await del('cmp-001');
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, 'campaign_was_ready');
  // archived
  const arch = await (await patch('cmp-001', { status: 'archived', expectedUpdatedAt: back.campaign.updatedAt })).json();
  assert.equal(arch.campaign.status, 'archived');
  r = await del('cmp-001');
  assert.equal((await r.json()).error, 'campaign_not_draft');
  // a draft with a sign-up
  await create(db, { slug: 'registros', titleEs: 'R' }); // cmp-002
  db.raw.prepare(`INSERT INTO campaign_registrations (campaign_id, name, whatsapp, lang, consent_at, consent_version, created_at) VALUES ('cmp-002', 'Ana', '5071234567', 'es', ?, 'v1', ?)`).run(T0, T0);
  const noDel = await (await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-002')).json();
  assert.equal(noDel.deletable, false);
  r = await del('cmp-002');
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, 'campaign_has_registrations');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaigns`).get().n, 2);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaign_registrations`).get().n, 1);
});

test('delete: a stale screen (the campaign changed since it was read) cannot delete', async () => {
  const db = fixture();
  await create(db);
  const { deleteCampaign } = await import('../src/lib/admin-db.js');
  assert.equal(await deleteCampaign(db, { id: 'cmp-001', seenUpdatedAt: 1, now: T0 + 5, actor: 'ed@x.com' }), false);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaigns`).get().n, 1);
});
