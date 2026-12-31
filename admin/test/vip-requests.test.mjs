// VIP self sign-up (public rules + approval in the admin) and Clientes > Perfiles (who receives what).
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { CONSENT_VERSION, MAX_PENDING, RATE_PER_MINUTE, handleSignup, hashJoinCode, MAX_TRIES, phoneDigits } from '../../src/lib/vip-signup-logic.ts';
import { related, withMatches } from '../src/lib/people.js';
import { todoColumns, waitingTotal } from '../public/admin/todo-format.js';
import { whatsappHref } from '../public/admin/vip.js';
import { memoryDb } from './helpers.mjs';

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const post = (db, email, path, body = {}) => call(db, email, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const get = async (db, email, path) => (await call(db, email, path)).json();
const fixture = () => {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  return db;
};
const NOW = Date.parse('2026-12-22T15:00:00Z');
const form = (over = {}) => ({ name: 'Ana Pérez', whatsapp: '6000-0000', email: 'Ana@Correo.com', interests: ['watch'], consent: true, emailConsent: true, ...over });
let made = 0;
/** A personal link for `whatsapp`, as the panel would make it; returns its code. */
async function linkFor(db, whatsapp) {
  const code = `AAAAAAAA${String(++made).padStart(4, '0')}`;
  db.raw.prepare(`INSERT INTO vip_signup_links (code_hash, name, whatsapp, created_by, created_at) VALUES (?, 'x', ?, 'x', 0)`).run(await hashJoinCode(code), whatsapp);
  return code;
}
const signup = async (db, over, now = NOW) => {
  const body = form(over);
  body.token ??= await linkFor(db, phoneDigits(body.whatsapp));
  return handleSignup({ db, now, body });
};
const count = (db, table) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

test('phoneDigits: a Panama number typed without the country code gets it; junk is refused', () => {
  assert.equal(phoneDigits('6000-0000'), '50760000000');
  assert.equal(phoneDigits('+507 6000 0000'), '50760000000');
  assert.equal(phoneDigits('00 1 305 555 0100'), '13055550100');
  for (const bad of ['123', '', null, 'x'.repeat(40)]) assert.equal(phoneDigits(bad), '', String(bad));
});

test('sign-up: stored pending with consent date and version, never in the VIP list; e-mail consent is its own box', async () => {
  const db = fixture();
  assert.deepEqual(await signup(db), { status: 200, body: { ok: true } });
  const r = db.raw.prepare('SELECT * FROM vip_requests').get();
  assert.deepEqual([r.name, r.whatsapp, r.email, r.status, r.consent_at, r.consent_version, r.email_consent_at], ['Ana Pérez', '50760000000', 'ana@correo.com', 'pending', NOW, CONSENT_VERSION, NOW]);
  assert.equal(count(db, 'vip_clients'), 0);
  assert.equal(count(db, 'vip_invites'), 0);
  await signup(db, { whatsapp: '6111-1111', emailConsent: false });
  assert.equal(db.raw.prepare('SELECT email_consent_at FROM vip_requests ORDER BY id DESC').get().email_consent_at, null);
});

test('sign-up validation: consent is required, e-mail consent needs an address, unknown interests are refused', async () => {
  const db = fixture();
  assert.equal((await signup(db, { consent: false })).body.fields.consent, 'required');
  assert.equal((await signup(db, { email: '' })).body.fields.email, 'required');
  assert.equal((await signup(db, { interests: ['boats'] })).body.fields.interests, 'invalid');
  assert.equal((await signup(db, { name: 'A', whatsapp: '1' })).status, 400);
  assert.equal(count(db, 'vip_requests'), 0);
});

test('sign-up: repeats, bots and numbers already in the list all get the same answer; a flood is capped for everyone', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO vip_clients (name, whatsapp, created_by, created_at, updated_by, updated_at) VALUES ('Ya está', '50760000000', 'x', 0, 'x', 0)`);
  const first = await signup(db);
  assert.deepEqual(await signup(db, { name: 'Otro nombre' }), first);
  assert.deepEqual(await signup(db, { website: 'http://spam' , whatsapp: '6222-2222' }), first);
  assert.equal(count(db, 'vip_requests'), 1);
  assert.equal(db.raw.prepare('SELECT name FROM vip_requests').get().name, 'Ana Pérez');
  for (let i = 1; i < RATE_PER_MINUTE; i++) await signup(db, { whatsapp: `6300-${1000 + i}` });
  assert.equal((await signup(db, { whatsapp: '6400-0000' })).status, 429);
  assert.equal((await signup(db)).status, 429, 'a known number is told the same');
  assert.equal((await signup(db, { whatsapp: '6400-0000' }, NOW + 61_000)).status, 200);
  const insert = db.raw.prepare(`INSERT INTO vip_requests (whatsapp, consent_at, consent_version, created_at) VALUES (?, 0, 'web-v1', 0)`);
  for (let i = count(db, 'vip_requests'); i < MAX_PENDING; i++) insert.run(`5076${String(i).padStart(7, '0')}`);
  assert.equal((await signup(db, { whatsapp: '6999-9999' }, NOW + 3_600_000)).status, 429);
  assert.equal((await handleSignup({ db: undefined, now: NOW, body: form({ token: 'AAAAAAAA0000' }) })).status, 503);
});

test('requests are seen and decided by owner and editor only, with a duplicate warning', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO vip_clients (name, whatsapp, created_by, created_at, updated_by, updated_at) VALUES ('Ana antigua', '60000000', 'x', 0, 'x', 0)`);
  await signup(db);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/vip')).status, 403);
  assert.equal((await post(db, 'sales@x.com', '/admin/api/vip/requests/1/approve')).status, 403);
  assert.equal((await post(db, 'sales@x.com', '/admin/api/vip/requests/1/reject')).status, 403);
  const out = await get(db, 'ed@x.com', '/admin/api/vip');
  assert.equal(out.requests.length, 1);
  assert.deepEqual(out.requests[0].duplicates, [{ id: 1, name: 'Ana antigua' }]);
  assert.equal(out.clients.length, 1, 'a pending request is not a client');
  assert.deepEqual(out.signupLinks, [], 'the used link is gone');
});

test('a personal link accepts only its own number, once; a forwarded one gets nowhere', async () => {
  const db = fixture();
  assert.equal((await post(db, 'sales@x.com', '/admin/api/vip/join-links', { name: 'Ana', whatsapp: '6000-0000' })).status, 403);
  assert.equal((await post(db, 'ed@x.com', '/admin/api/vip/join-links', { name: 'Ana', whatsapp: '1' })).status, 400);
  const res = await post(db, 'ed@x.com', '/admin/api/vip/join-links', { name: 'Ana', whatsapp: '6000-0000' });
  assert.equal(res.status, 201);
  const token = (await res.json()).link.match(/\/vip\/inscripcion#t=([0-9A-Z]{12})$/)[1];
  const send = (over) => handleSignup({ db, now: Date.now(), body: form({ token, ...over }) });
  assert.equal((await send({ token: undefined })).status, 403);
  assert.equal((await send({ token: 'ZZZZZZZZZZZZ' })).status, 403);
  assert.equal((await send({ whatsapp: '6999-9999' })).status, 403, 'someone else');
  assert.equal(count(db, 'vip_requests'), 0);
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 403, 'single use');
  assert.equal(count(db, 'vip_requests'), 1);
  const row = db.raw.prepare('SELECT name, whatsapp, used_at FROM vip_signup_links').get();
  assert.deepEqual([row.name, row.whatsapp, row.used_at > 0], ['', '', true]);
});

test('a link stops after too many wrong numbers, and a revoked one does not work', async () => {
  const db = fixture();
  const token = await linkFor(db, '50760000000');
  for (let i = 0; i < MAX_TRIES; i++) await signup(db, { token, whatsapp: '6999-9999' });
  assert.equal((await signup(db, { token })).status, 403);
  const other = await linkFor(db, '50760000000');
  assert.equal((await post(db, 'boss@x.com', '/admin/api/vip/join-links/2/revoke')).status, 200);
  assert.equal((await signup(db, { token: other })).status, 403);
  assert.equal(count(db, 'vip_requests'), 0);
});

test('approve: client with the web consent, one invitation, request wiped; a second tap makes nothing', async () => {
  const db = fixture();
  await signup(db);
  const res = await post(db, 'ed@x.com', '/admin/api/vip/requests/1/approve', { days: 30 });
  assert.equal(res.status, 201);
  const out = await res.json();
  assert.match(out.link, /\/vip#t=[0-9A-Z]{12}$/);
  assert.equal(out.client.whatsapp, '50760000000');
  assert.equal(out.client.consentOn, '2026-12-22');
  assert.ok(out.client.consentNote.includes(CONSENT_VERSION));
  assert.equal(out.client.emailable, true);
  assert.equal(out.client.emailConsentVersion, CONSENT_VERSION);
  assert.equal(count(db, 'vip_invites'), 1);
  assert.equal(db.raw.prepare('SELECT client_id FROM vip_invites').get().client_id, out.client.id);
  const r = db.raw.prepare('SELECT * FROM vip_requests').get();
  assert.deepEqual([r.status, r.client_id, r.name, r.whatsapp, r.email, r.decided_by], ['approved', out.client.id, '', '', '', 'ed@x.com']);
  assert.equal((await post(db, 'ed@x.com', '/admin/api/vip/requests/1/approve')).status, 409);
  assert.equal(count(db, 'vip_clients'), 1);
  assert.equal(count(db, 'vip_invites'), 1);
});

test('reject: the personal data is erased and nothing else is made; the number may ask again', async () => {
  const db = fixture();
  await signup(db);
  assert.equal((await post(db, 'boss@x.com', '/admin/api/vip/requests/1/reject')).status, 200);
  assert.equal((await post(db, 'boss@x.com', '/admin/api/vip/requests/1/reject')).status, 409);
  const r = db.raw.prepare('SELECT * FROM vip_requests').get();
  assert.deepEqual([r.status, r.name, r.whatsapp, r.email, r.interests], ['rejected', '', '', '', '']);
  assert.equal(count(db, 'vip_clients') + count(db, 'vip_invites'), 0);
  await signup(db, {}, NOW + 100_000);
  assert.equal(count(db, 'vip_requests'), 2);
});

test('Por responder: pending requests are announced to owner and editor, never to sales', async () => {
  const db = fixture();
  await signup(db);
  for (const who of ['boss@x.com', 'ed@x.com']) {
    const t = await get(db, who, '/admin/api/clients/todo');
    assert.deepEqual(t.vip.requests, { waiting: 1, items: [{ name: 'Ana Pérez', createdAt: NOW }] });
    assert.equal(waitingTotal(t), 1);
    const waiting = todoColumns(t, ['vip']).find((c) => c.key === 'waiting');
    const block = waiting.blocks.find((b) => b.key === 'signups');
    assert.deepEqual([block.title, block.count, block.button.tab], ['Solicitud de Hunter por aprobar', 1, 'vip']);
  }
  const sales = await get(db, 'sales@x.com', '/admin/api/clients/todo');
  assert.equal(sales.vip, undefined);
  assert.equal(JSON.stringify(sales).includes('Ana Pérez'), false);
});

test('private catalog window: owner and editor get how many entries invited clients see today; sales gets nothing', async () => {
  const db = fixture();
  const add = db.raw.prepare(`INSERT INTO vip_entries (kind, title_es, active, reserved_until, created_at, updated_at, updated_by) VALUES ('piece', 'x', ?, ?, 0, 0, 'x')`);
  add.run(1, null); add.run(0, null); add.run(1, 1);
  for (const path of ['/admin/api/summary', '/admin/api/vip']) assert.deepEqual((await get(db, 'ed@x.com', path)).privateCatalog, { visible: 1, hidden: 2 }, path);
  assert.equal((await get(db, 'sales@x.com', '/admin/api/summary')).privateCatalog, undefined);
});

test('approve: a number already in the list uses that record; its name stays and no second client is made', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO vip_clients (id, name, whatsapp, interests, notes, consent_note, email, email_consent_on, email_consent_version, email_token, created_by, created_at, updated_by, updated_at)
    VALUES (7, 'Sra. Pérez', '60000000', 'jewelry', 'prefiere oro', 'permiso por confirmar', 'vieja@correo.com', '2026-01-01', 'v0', 't', 'x', 0, 'x', 0)`);
  await signup(db, { emailConsent: false });
  const res = await post(db, 'ed@x.com', '/admin/api/vip/requests/1/approve');
  assert.equal(res.status, 201);
  const out = await res.json();
  assert.deepEqual([out.existing, out.client.id, out.client.name, out.client.notes, out.client.interests], [true, 7, 'Sra. Pérez', 'prefiere oro', ['jewelry', 'watch']]);
  assert.ok(out.client.consentNote.includes(CONSENT_VERSION));
  assert.deepEqual([out.client.email, out.client.emailConsentOn], ['vieja@correo.com', '2026-01-01'], 'an unticked box takes nothing away');
  assert.equal(count(db, 'vip_clients'), 1);
  assert.equal(db.raw.prepare('SELECT client_id FROM vip_invites').get().client_id, 7);
  assert.equal(db.raw.prepare('SELECT client_id, whatsapp FROM vip_requests').get().client_id, 7);
  assert.equal((await post(db, 'ed@x.com', '/admin/api/vip/requests/1/approve')).status, 409);
});

test('approve into an existing record: a ticked e-mail box is a new consent for that address', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO vip_clients (name, whatsapp, email_optout_at, created_by, created_at, updated_by, updated_at) VALUES ('Ana', '50760000000', 5, 'x', 0, 'x', 0)`);
  await signup(db);
  const out = await (await post(db, 'ed@x.com', '/admin/api/vip/requests/1/approve')).json();
  assert.deepEqual([out.client.email, out.client.emailConsentVersion, out.client.emailOptOutAt, out.client.emailable], ['ana@correo.com', CONSENT_VERSION, null, true]);
});

test('WhatsApp group link: owner and editor save or remove it; only a group invitation address is accepted', async () => {
  const db = fixture();
  const put = (who, url) => call(db, who, '/admin/api/vip/group-link', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
  const good = 'https://chat.whatsapp.com/AbCdEf1234567890';
  assert.equal((await put('sales@x.com', good)).status, 403);
  for (const bad of ['https://evil.com/AbCdEf1234567890', 'https://chat.whatsapp.com/abc def', 'javascript:alert(1)', 5]) assert.equal((await put('ed@x.com', bad)).status, 400, String(bad));
  assert.equal((await put('ed@x.com', ` ${good} `)).status, 200);
  assert.equal((await get(db, 'boss@x.com', '/admin/api/vip')).groupLink, good);
  assert.ok(decodeURIComponent(whatsappHref('50760000000', 'Ana', 'L', good)).includes(good));
  assert.equal(decodeURIComponent(whatsappHref('50760000000', 'Ana', 'L')).includes('grupo'), false);
  assert.equal((await put('boss@x.com', '')).status, 200);
  assert.equal((await get(db, 'boss@x.com', '/admin/api/vip')).groupLink, '');
});

// ── Perfiles ──
const people = () => {
  const db = fixture();
  db.raw.exec(`
    INSERT INTO customers (id, email, name, whatsapp, consent_on, consent_version, created_at) VALUES (1, 'ana@correo.com', 'Ana Cuenta', '', 0, 'v1', 0), (2, 'otra@correo.com', 'Otra', '50769999999', 0, 'v1', 0);
    INSERT INTO points_ledger (customer_id, delta, reason, note, created_by, created_at) VALUES (1, 50, 'adjustment', 'x', 'x', 0);
    INSERT INTO wishlists (id, owner_customer_id, slug, title, occasion, kind, goal_cents, created_at) VALUES (1, 1, 'abcdefghij', 'Cumple', 'cumpleanos', 'wallet', 10000, 0);
    INSERT INTO vip_clients (id, name, whatsapp, email, created_by, created_at, updated_by, updated_at) VALUES (1, 'Ana VIP', '50760000000', 'ana@correo.com', 'x', 0, 'x', 0);
    INSERT INTO buyers (id, name, whatsapp, created_by, created_at) VALUES (1, 'Ana Compra', '60000000', 'x', 0);
    INSERT INTO appointments (kind, slot_start, name, whatsapp, consent_at, consent_version, created_at) VALUES ('view', 1, 'Ana', '50760000000', 0, 'v1', 0);
    INSERT INTO consulta_shares (product, name, contact, consent_at, consent_version, created_at) VALUES ('buril', 'Ana', '+507 6000-0000', 0, 'v1', 0);
  `);
  return db;
};

test('matching is direct only and proposed; a recorded link says so', () => {
  const vip = { source: 'vip', id: 1, whatsapp: '50760000000', email: 'a@b.co' };
  const buyer = { source: 'comprador', id: 1, whatsapp: '6000-0000' };
  const account = { source: 'cuenta', id: 1, whatsapp: '', email: 'A@B.CO' };
  assert.deepEqual(related(vip, [vip, buyer, account]).map((r) => r.via), ['whatsapp', 'correo']);
  assert.deepEqual(related(buyer, [vip, buyer, account]).map((r) => r.source), ['vip'], 'the account is not chained through the VIP record');
  assert.equal(related(vip, [{ source: 'comprador', id: 2, whatsapp: '', vipClientId: 1 }])[0].via, 'vinculado');
  assert.deepEqual(withMatches([vip, buyer, account]).map((p) => p.matches), [2, 1, 1]);
});

test('profiles by role: each role receives only the lists and blocks it may already open', async () => {
  const db = people();
  const list = async (who) => (await get(db, who, '/admin/api/people')).sources;
  assert.deepEqual(await list('boss@x.com'), ['cuenta', 'vip', 'comprador']);
  assert.deepEqual(await list('ed@x.com'), ['cuenta', 'vip']);
  assert.deepEqual(await list('sales@x.com'), ['cuenta', 'comprador']);

  const owner = await get(db, 'boss@x.com', '/admin/api/people/cuenta/1');
  assert.deepEqual(owner.records.map((r) => [r.source, r.via]), [['cuenta', ''], ['vip', 'correo']]);
  assert.equal(owner.accounts[0].balance, 50);
  assert.equal(owner.accounts[0].wishlists.length, 1);

  const ownerVip = await get(db, 'boss@x.com', '/admin/api/people/vip/1');
  assert.deepEqual(ownerVip.records.map((r) => r.source).sort(), ['comprador', 'cuenta', 'vip']);
  assert.equal(ownerVip.appointments.length, 1);
  assert.equal(ownerVip.consultas.length, 1);

  const editor = await get(db, 'ed@x.com', '/admin/api/people/vip/1');
  assert.deepEqual(editor.records.map((r) => r.source).sort(), ['cuenta', 'vip']);
  assert.deepEqual(editor.buyers, []);
  assert.equal(editor.appointments, undefined);
  assert.equal(editor.consultas, undefined);
  assert.equal(editor.accounts[0].wishlists, undefined);
  assert.equal(editor.accounts[0].contributions, undefined);
  assert.equal(JSON.stringify(editor).includes('Ana Compra'), false);

  const sales = await get(db, 'sales@x.com', '/admin/api/people/comprador/1');
  assert.deepEqual(sales.records.map((r) => r.source), ['comprador']);
  assert.deepEqual(sales.vip, []);
  assert.equal(sales.appointments.length, 1);
  assert.equal(JSON.stringify(sales).includes('Ana VIP'), false);
  const salesAccount = await get(db, 'sales@x.com', '/admin/api/people/cuenta/1');
  assert.equal(salesAccount.accounts[0].wishlists, undefined);
  assert.equal(JSON.stringify(salesAccount).includes('Cumple'), false);

  assert.equal((await call(db, 'sales@x.com', '/admin/api/people/vip/1')).status, 403);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/people/comprador/1')).status, 403);
  assert.equal((await call(db, 'nadie@x.com', '/admin/api/people')).status, 403);
});

test('profiles are read-only: no write method, and opening them links nothing', async () => {
  const db = people();
  assert.equal((await post(db, 'boss@x.com', '/admin/api/people/vip/1')).status, 405);
  await get(db, 'boss@x.com', '/admin/api/people/cuenta/1');
  assert.equal(db.raw.prepare('SELECT vip_client_id FROM customers WHERE id = 1').get().vip_client_id, null);
  assert.equal((await call(db, 'boss@x.com', '/admin/api/people/vip/99')).status, 404);
});
