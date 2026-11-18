import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { CODE_LENGTH, formatCode, hashCode, inviteLink, newCode, parseEntry, parseInvite } from '../src/lib/vip.js';
import { hashCode as publicHash, normalizeCode, handleMenu } from '../../src/lib/vip-logic.ts';
import { memoryDb } from './helpers.mjs';

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function fixture() {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  return db;
}
const events = (db) => db.raw.prepare(`SELECT entity, entity_id, field, old_value, new_value, actor FROM vip_events ORDER BY id`).all().map((r) => ({ ...r }));

test('the admin and the public side agree on the code format and the hash (drift fails here)', async () => {
  for (let i = 0; i < 50; i++) {
    const c = newCode();
    assert.equal(c.length, CODE_LENGTH);
    assert.equal(normalizeCode(c), c); // every generated code is accepted by the public parser
    assert.equal(normalizeCode(formatCode(c)), c);
    assert.equal(await hashCode(c), await publicHash(c));
  }
  assert.equal(inviteLink('K7QM2WXP9DRT'), 'https://panamatreasures.com/vip#t=K7QM2WXP9DRT');
  assert.notEqual(newCode(), newCode());
});

test('owner and editor use the VIP area; sales never do', async () => {
  const db = fixture();
  assert.equal((await call(db, 'sales@x.com', '/admin/api/vip')).status, 403);
  assert.equal((await send(db, 'sales@x.com', 'POST', '/admin/api/vip/invites', { label: 'Sr. Pérez' })).status, 403);
  for (const who of ['boss@x.com', 'ed@x.com']) assert.equal((await call(db, who, '/admin/api/vip')).status, 200);
});

test('an invite: the code is shown once, only its hash is stored, it opens the menu, and revoking closes it at once', async () => {
  const db = fixture();
  await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'piece', titleEs: 'Rolex privado', titleEn: 'Private Rolex', priceUsd: 12000, active: true });
  const res = await send(db, 'ed@x.com', 'POST', '/admin/api/vip/invites', { label: 'Sr. Pérez', days: 30 });
  assert.equal(res.status, 201);
  const out = await res.json();
  assert.match(out.link, /^https:\/\/panamatreasures\.com\/vip#t=[0-9A-Z]{12}$/);
  const code = out.link.split('=')[1];
  const stored = db.raw.prepare('SELECT * FROM vip_invites').get();
  assert.equal(stored.code_hash, await publicHash(code));
  assert.ok(!JSON.stringify({ ...stored }).includes(code));
  assert.ok(stored.expires_at > Date.now());
  // the public handler opens it...
  const open = await handleMenu({ code, db, now: Date.now() });
  assert.equal(open.status, 200);
  assert.equal(open.body.entries[0].titleEs, 'Rolex privado');
  // ...the list shows it (without the code), then revoke closes it
  const list = await (await call(db, 'boss@x.com', '/admin/api/vip')).json();
  assert.equal(list.invites[0].state, 'active');
  assert.equal(list.invites[0].uses, 1);
  assert.ok(!JSON.stringify(list).includes(code));
  assert.equal((await send(db, 'boss@x.com', 'POST', `/admin/api/vip/invites/${out.id}/revoke`, {})).status, 200);
  assert.equal((await handleMenu({ code, db, now: Date.now() })).status, 404);
  assert.equal((await send(db, 'boss@x.com', 'POST', `/admin/api/vip/invites/${out.id}/revoke`, {})).status, 404); // already revoked
  assert.equal((await (await call(db, 'boss@x.com', '/admin/api/vip')).json()).invites[0].state, 'revoked');
});

test('history carries ids and field names, never a label, a code or a title', async () => {
  const db = fixture();
  const inv = await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/invites', { label: 'Sr. Pérez Confidencial' })).json();
  await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'offer', titleEs: 'Oferta secreta', titleEn: '' });
  await send(db, 'ed@x.com', 'POST', `/admin/api/vip/invites/${inv.id}/revoke`, {});
  const log = JSON.stringify(events(db));
  for (const secret of ['Pérez', 'Confidencial', 'secreta', inv.link.split('=')[1]]) assert.ok(!log.includes(secret), secret);
  assert.deepEqual(events(db).map((e) => e.field), ['created', 'entry_saved', 'revoked']);
});

test('entries: create, edit, hide, delete; the image must be on the media host; a bad body is refused', async () => {
  const db = fixture();
  const bad = await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'piece', titleEs: 'X', image: 'https://evil.example/x.png' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).fields.image, 'invalid');
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'piece' })).status, 400); // a title is needed
  assert.equal((await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'piece', titleEs: 'X', priceUsd: -5 })).status, 400);
  const ok = await send(db, 'ed@x.com', 'POST', '/admin/api/vip/entries', { kind: 'piece', titleEs: 'Cartier', image: 'https://media.panamatreasures.com/vip/abc.jpg', sort: 3 });
  const { entry } = await ok.json();
  assert.equal(entry.active, true);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', `/admin/api/vip/entries/${entry.id}`, { priceUsd: 8000, active: false })).status, 200);
  const row = db.raw.prepare('SELECT price_usd, active FROM vip_entries').get();
  assert.deepEqual({ ...row }, { price_usd: 8000, active: 0 });
  assert.equal((await send(db, 'ed@x.com', 'PATCH', `/admin/api/vip/entries/${entry.id}`, { nope: 1 })).status, 400);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/vip/entries/999', { sort: 1 })).status, 404);
  assert.equal((await call(db, 'ed@x.com', `/admin/api/vip/entries/${entry.id}`, { method: 'DELETE' })).status, 200);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM vip_entries').get().n, 0);
});

test('an appointment that came through an invitation shows it on the board', async () => {
  const db = fixture();
  const inv = await (await send(db, 'ed@x.com', 'POST', '/admin/api/vip/invites', { label: 'Sra. Gómez' })).json();
  db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, lang, consent_at, consent_version, created_at, invite_id) VALUES ('view', '', ?, 'Ana', '5076000000', 'es', 1, 'v1', 1, ?)`).run(Date.now() + 5 * 86_400_000, inv.id);
  const out = await (await call(db, 'boss@x.com', '/admin/api/leads/appointments')).json();
  assert.deepEqual(out.appointments[0].invite, { id: inv.id, label: 'Sra. Gómez' });
});

test('parseInvite and parseEntry', () => {
  assert.equal(parseInvite({ label: 'A' }, 0).err.fields.label, 'invalid');
  assert.equal(parseInvite({ label: 'Ana', days: 0 }, 0).err.fields.days, 'invalid');
  assert.equal(parseInvite({ label: 'Ana' }, 5).expiresAt, null);
  assert.equal(parseInvite({ label: 'Ana', days: 2 }, 5).expiresAt, 5 + 2 * 86_400_000);
  assert.equal(parseEntry(null).err.fields.body, 'object');
  assert.equal(parseEntry({}, { partial: true }).err.fields.body, 'empty');
});

test('a VIP picture is stored as vip/<hash>.<ext> and refused when it is not an image', async () => {
  const db = fixture();
  const puts = [];
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: { put: async (k, b, o) => puts.push([k, o.httpMetadata.contentType]) } };
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);
  const put = (body) => worker.fetch(new Request('http://localhost:8788/admin/api/vip/upload', { method: 'PUT', body, headers: { 'X-Dev-Email': 'ed@x.com', 'X-Requested-With': 'admin' } }), env);
  const ok = await put(png);
  assert.equal(ok.status, 200);
  const out = await ok.json();
  assert.match(out.url, /^https:\/\/media\.panamatreasures\.com\/vip\/[0-9a-f]{12}\.png$/);
  assert.equal(puts[0][1], 'image/png');
  assert.equal((await put(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).status, 415);
});
