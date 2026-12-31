import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { CONTACT_CONSENT_NOTE, endOfPanamaDay, parseClient, parseEntry, parseInvite, parsePurchase, panamaDay } from '../src/lib/vip.js';
import { handleMenu } from '../../src/lib/vip-logic.ts';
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
const DAY = 86_400_000;
const watch = (over = {}) => ({ kind: 'piece', brand: 'Rolex', model: 'Submariner', reference: '124060', movement: 'Automatic', caseSizeMm: 41, hasBox: true, hasPapers: true, ...over });

test('Panama day arithmetic: the reservation ends at the end of that Panama day (UTC-5), invalid dates are refused', () => {
  assert.equal(endOfPanamaDay('2026-11-27'), Date.parse('2026-11-28T04:59:59.999Z'));
  assert.equal(panamaDay(endOfPanamaDay('2026-11-27')), '2026-11-27');
  for (const bad of ['2026-02-30', '27/11/2026', '', null, 20261127]) assert.equal(endOfPanamaDay(bad), null, String(bad));
});

test('parseClient: name and a plausible phone; interests from the fixed list; a new client needs the consent box; unknown keys refused', () => {
  assert.equal(parseClient({ name: 'A' }).err.fields.name, 'invalid');
  assert.equal(parseClient({ name: 'Ana', whatsapp: '123' }).err.fields.whatsapp, 'invalid');
  assert.equal(parseClient({ name: 'Ana', interests: ['boats'] }).err.fields.interests, 'invalid');
  assert.equal(parseClient({ name: 'Ana', consentOn: '2026-11-20' }).err.fields.consentOn, 'unknown');
  for (const consent of [undefined, false, 'true', 1]) assert.equal(parseClient({ name: 'Ana', whatsapp: '50760000000', consent }, { creating: true }).err.fields.consent, 'required');
  assert.equal(parseClient({ consent: true }, { partial: true }).err.fields.consent, 'unknown');
  const made = parseClient({ name: 'Ana', whatsapp: '50760000000', consent: true }, { creating: true, today: '2026-12-23' });
  assert.deepEqual([made.consentNote, made.consentOn], [CONTACT_CONSENT_NOTE, '2026-12-23']);
  assert.equal(parseClient({ name: 'Ana', hax: 1 }).err.fields.hax, 'unknown');
  assert.deepEqual(parseClient({ name: ' Ana  Pérez ', whatsapp: '+507 6000-0000', interests: ['gem', 'watch'] }),
    { name: 'Ana Pérez', whatsapp: '50760000000', interests: 'watch,gem', notes: '', email: '', emailConsent: false });
  assert.equal(parseClient({}, { partial: true }).err.fields.body, 'empty');
});

test('parsePurchase has no price field and refuses one', () => {
  assert.equal(parsePurchase({ description: 'Rolex', priceUsd: 5 }).err.fields.priceUsd, 'unknown');
  assert.deepEqual(parsePurchase({ description: 'Rolex Submariner', boughtOn: '2026-05-02' }), { description: 'Rolex Submariner', boughtOn: '2026-05-02', notes: '' });
  assert.equal(parsePurchase({ description: 'x' }).err.fields.description, 'invalid');
});

test('parseInvite: a client replaces the label; without one the label is still required', () => {
  assert.equal(parseInvite({}, 0).err.fields.label, 'invalid');
  assert.equal(parseInvite({ clientId: 'x' }, 0).err.fields.clientId, 'invalid');
  assert.equal(parseInvite({ clientId: 4 }, 0).clientId, 4);
});

test('owner and editor manage clients; sales never see them', async () => {
  const db = fixture();
  assert.equal((await send(db, 'sales@x.com', 'POST', '/admin/api/vip/clients', { name: 'Ana' })).status, 403);
  for (const who of ['boss@x.com', 'ed@x.com']) assert.equal((await send(db, who, 'POST', '/admin/api/vip/clients', { name: `Cliente ${who}`, whatsapp: '50760001111', consent: true })).status, 201);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/vip')).status, 403);
});

test('client life: create, edit, purchase history, invite through the client, delete on request wipes everything personal', async () => {
  const db = fixture();
  const { client } = await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients', { name: 'Sr. Pérez Secreto', whatsapp: '+507 6111-2222', interests: ['watch'], notes: 'Prefiere acero', consent: true })).json();
  assert.equal((await send(db, 'ed@x.com', 'PATCH', `/admin/api/vip/clients/${client.id}`, { interests: ['watch', 'jewelry'] })).status, 200);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/vip/clients/999', { notes: 'x' })).status, 404);
  const p = await send(db, 'ed@x.com', 'POST', `/admin/api/vip/clients/${client.id}/purchases`, { description: 'Omega Speedmaster', boughtOn: '2025-12-24' });
  assert.equal(p.status, 201);
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients/999/purchases', { description: 'Omega' })).status, 404);
  // the invite belongs to the client and is named after them
  const inv = await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/invites', { clientId: client.id, days: 30 })).json();
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/vip/invites', { clientId: 999 })).status, 400);
  let list = await (await call(db, 'boss@x.com', '/admin/api/vip')).json();
  assert.equal(list.clients[0].interests.join(), 'watch,jewelry');
  assert.equal(list.clients[0].purchases[0].description, 'Omega Speedmaster');
  assert.equal(list.clients[0].invites[0].id, inv.id);
  assert.equal(list.invites[0].label, 'Sr. Pérez Secreto');
  // no personal value ever reaches an event
  const log = JSON.stringify([...db.raw.prepare('SELECT * FROM vip_client_events').all(), ...db.raw.prepare('SELECT * FROM vip_events').all()]);
  // The whole number, not a piece of it: the log holds millisecond timestamps, and four digits like '6111' show up in one of them now and then (it made CI fail by chance).
  for (const secret of ['Pérez', 'Secreto', '6111-2222', '61112222', 'acero', 'Omega', 'local']) assert.ok(!log.includes(secret), secret);
  // erase on request
  const code = inv.link.split('=')[1];
  assert.equal((await handleMenu({ code, db, now: Date.now() })).status, 200);
  assert.equal((await call(db, 'boss@x.com', `/admin/api/vip/clients/${client.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call(db, 'boss@x.com', `/admin/api/vip/clients/${client.id}`, { method: 'DELETE' })).status, 404);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM vip_clients').get().n, 0);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM vip_purchases').get().n, 0);
  assert.equal((await handleMenu({ code, db, now: Date.now() })).status, 404); // the link stops working
  list = await (await call(db, 'boss@x.com', '/admin/api/vip')).json();
  assert.equal(list.invites[0].label, 'Cliente eliminado');
  assert.ok(!JSON.stringify(list).includes('Pérez'));
  assert.deepEqual(db.raw.prepare('SELECT field FROM vip_client_events ORDER BY id').all().map((r) => r.field),
    ['created', 'updated', 'purchase_added', 'deleted']);
});

test('purchase delete is scoped to its client', async () => {
  const db = fixture();
  const a = (await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients', { name: 'Ana', whatsapp: '50760001111', consent: true })).json()).client.id;
  const b = (await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients', { name: 'Beto', whatsapp: '50760002222', consent: true })).json()).client.id;
  const { id } = await (await send(db, 'ed@x.com', 'POST', `/admin/api/vip/clients/${a}/purchases`, { description: 'Seiko' })).json();
  assert.equal((await call(db, 'ed@x.com', `/admin/api/vip/clients/${b}/purchases/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await call(db, 'ed@x.com', `/admin/api/vip/clients/${a}/purchases/${id}`, { method: 'DELETE' })).status, 200);
});

test('a reserved piece: details are kept, the title comes from brand and model, and it leaves the menu after its last day', async () => {
  const db = fixture();
  const until = panamaDay(Date.now() + 2 * DAY);
  const res = await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', watch({ reservedUntil: until }));
  assert.equal(res.status, 201);
  const { entry } = await res.json();
  assert.equal(entry.titleEs, 'Rolex Submariner');
  assert.equal(entry.reservedUntilDay, until);
  assert.equal(entry.hasBox, true);
  await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'offer', titleEs: 'Sin fecha' }); // no end date: always shown
  const code = (await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/invites', { label: 'Ana' })).json()).link.split('=')[1];
  const now = Date.now();
  const open = await handleMenu({ code, db, now });
  assert.deepEqual(open.body.entries.map((e) => e.titleEs), ['Rolex Submariner', 'Sin fecha']);
  assert.equal(open.body.entries[0].reference, '124060');
  assert.equal(open.body.entries[0].priceUsd, null); // no price yet
  assert.equal(open.body.entries[0].reservedUntil, entry.reservedUntil);
  const lastMs = entry.reservedUntil;
  assert.equal((await handleMenu({ code, db, now: lastMs })).body.entries.length, 1); // the instant it ends it is gone
  assert.equal((await handleMenu({ code, db, now: lastMs - 1 })).body.entries.length, 2);
});

test('reserved piece validation', () => {
  assert.equal(parseEntry(watch({ reservedUntil: '2026-02-30' })).err.fields.reservedUntil, 'invalid');
  assert.equal(parseEntry(watch({ movement: 'Solar' })).err.fields.movement, 'invalid');
  assert.equal(parseEntry(watch({ itemKind: 'boat' })).err.fields.itemKind, 'invalid');
  assert.equal(parseEntry({ kind: 'piece', brand: 'Rolex' }).err.fields.titleEs, 'required'); // brand alone is not a title
  assert.equal(parseEntry(watch({ caseSizeMm: -1 })).err.fields.caseSizeMm, 'invalid');
  assert.equal(parseEntry({ reservedUntil: '' }, { partial: true }).reservedUntil, null); // clearing the end date
});

// ── LEAK TESTS ── a VIP piece must be unreachable from every public export. ──
test('LEAK: a VIP piece never enters items, specs, photos or the approval queue', async () => {
  const db = fixture();
  await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', watch({ titleEs: 'PIEZA-SOLO-VIP-9X', image: 'https://media.panamatreasures.com/vip/abc123.jpg' }));
  await send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients', { name: 'Cliente-Privado-9X', whatsapp: '50760001111', consent: true });
  for (const t of ['items', 'watch_specs', 'item_photos', 'catalog_drafts', 'campaigns', 'campaign_items', 'enquiries']) {
    assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
  }
});

test('LEAK: only the VIP files read the VIP tables; no export script, public page, workflow or feed names them', () => {
  // fileURLToPath, not .pathname: a folder with a space ("backup 23.2.2026") comes back percent-encoded and scandir fails.
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const allowed = new Set([
    'admin/src/lib/admin-db.js', 'admin/src/lib/buyers-db.js', 'admin/src/lib/sales-db.js', 'admin/src/lib/vip.js', 'admin/src/routes/api.js', 'src/lib/vip-logic.ts', 'src/app/api/vip/menu/route.ts', 'scripts/test-vip.mjs',
    'src/lib/vip-email-logic.ts', 'scripts/test-vip-email.mjs', // the opt-out reads vip_clients by its token and nothing else
    'admin/src/lib/people-db.js', // Clientes > Perfiles: SELECT only, sent per role (admin/test/vip-requests.test.mjs); admin, never public
  ]);
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(root, dir))) {
      if (['node_modules', '.git', '.next', 'test', 'tests', 'docs', 'catalogo junio', 'catalogo mayo', 'catalogo octubre 19'].includes(name)) continue;
      const rel = join(dir, name);
      const st = statSync(join(root, rel));
      if (st.isDirectory()) { walk(rel); continue; }
      if (!/\.(js|mjs|ts|tsx|py|yml|yaml|json|sql|toml|md|txt)$/.test(name) || /^migrations\//.test(rel) || /^public\/(images|fonts)/.test(rel)) continue;
      if (allowed.has(rel)) continue;
      const text = readFileSync(join(root, rel), 'utf8');
      if (/vip_entries|vip_clients|vip_purchases|vip_client_events|vip_email_log/.test(text)) offenders.push(rel);
    }
  };
  for (const d of ['admin/src', 'admin/public', 'src', 'scripts', '.github']) walk(d);
  assert.deepEqual(offenders, []);
});

test('coleccionables is an interest a client can have', () => {
  assert.equal(parseClient({ name: 'Ana', whatsapp: '50760000000', interests: ['collectible', 'watch'] }).interests, 'watch,collectible');
});
