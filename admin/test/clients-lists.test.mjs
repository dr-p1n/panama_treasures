import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const BOM = '﻿';
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'boss@x.com', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const bytes = async (res) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(await res.arrayBuffer()).replace(BOM, ''); // the BOM itself is checked on the raw bytes

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  db.raw.prepare(`INSERT INTO campaigns (id, slug, status, title_es, created_at, updated_at, updated_by) VALUES ('cmp-001','bf','ready','Black Friday',?,?,'x')`).run(T0, T0);
  const reg = db.raw.prepare(`INSERT INTO campaign_registrations (campaign_id, name, whatsapp, email, message, lang, consent_at, consent_version, status, created_at) VALUES ('cmp-001', ?, ?, '', '', 'es', ?, 'v1', ?, ?)`);
  reg.run('Ana Registro', '50761234567', T0, 'new', T0 + 1000);
  reg.run('=HYPERLINK("http://evil")', '50769999999', T0, 'contacted', T0 + 2000);
  const ap = db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, email, message, lang, consent_at, consent_version, status, created_at) VALUES (?, '', ?, ?, ?, '', '', 'es', ?, 'v1', ?, ?)`);
  ap.run('view', Date.now() + 5 * 86_400_000, 'Beto Cita', '50762223333', T0, 'requested', T0 + 3000);
  ap.run('sell', Date.now() + 6 * 86_400_000, 'Carla Confirmada', '50764445555', T0, 'confirmed', T0 + 4000);
  ap.run('view', Date.now() - 6 * 86_400_000, 'Pasada', '50764446666', T0, 'confirmed', T0 + 5000);
  db.raw.prepare(`INSERT INTO consulta_shares (product, material, certainty, name, contact, lang, consent_at, consent_version, mail_team, mail_client, sheet, status, created_at) VALUES ('quilate','oro','probable','Dani Consulta','50766667777','es',?, 'v1','sent','sent','sent','new',?)`).run(T0, T0 + 6000);
  return db;
}

test('Agregar cliente: name, WhatsApp and how the person agreed to be contacted (Ley 81) are required, with the field named', async () => {
  const db = fixture();
  const post = (body) => send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients', body);
  const bad = await post({ name: 'Ana', interests: ['watch'] });
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).fields, { whatsapp: 'required', consent: 'required' });
  assert.deepEqual((await (await post({ name: 'A', whatsapp: '12', consent: false })).json()).fields, { name: 'invalid', whatsapp: 'invalid', consent: 'required' });
  const ok = await post({ name: 'Ana Pérez', whatsapp: '+507 6000-1111', interests: ['watch', 'gem'], consent: true, notes: 'Prefiere acero' });
  assert.equal(ok.status, 201);
  const { client } = await ok.json();
  assert.deepEqual([client.name, client.whatsapp, client.interests, client.consentNote], ['Ana Pérez', '50760001111', ['watch', 'gem'], 'La persona aceptó que Panama Treasures la contacte. (texto equipo-v1)']);
  // editing an existing client is still partial: no consent needed to fix a typo
  assert.equal((await send(db, 'ed@x.com', 'PATCH', `/admin/api/vip/clients/${client.id}`, { notes: 'otra' })).status, 200);
});

test('CSV of VIP clients: owner and editor, BOM, Spanish headers, formulas neutralised, a log line with who and how many but no name', async () => {
  const db = fixture();
  await send(db, 'ed@x.com', 'POST', '/admin/api/vip/clients', { name: '=SUM(A1)', whatsapp: '50760001111', interests: ['watch', 'jewelry'], consent: true });
  const logs = [];
  const orig = console.log; console.log = (m) => logs.push(m);
  let res; try { res = await call(db, 'ed@x.com', '/admin/api/vip/clients.csv'); } finally { console.log = orig; }
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const raw = new Uint8Array(await res.clone().arrayBuffer());
  assert.deepEqual([...raw.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = await bytes(res);
  assert.match(text, /^Nombre,WhatsApp,Intereses,/);
  assert.match(text, /'=SUM\(A1\)/);
  assert.match(text, /Relojes \/ Joyas/);
  const line = logs.map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((l) => l?.msg === 'clients.exported');
  assert.deepEqual([line.list, line.by, line.count], ['vip_clients', 'ed@x.com', 1]);
  assert.ok(!logs.join('').includes('SUM'));
  assert.equal((await call(db, 'sales@x.com', '/admin/api/vip/clients.csv')).status, 403);
  assert.equal((await call(db, 'boss@x.com', '/admin/api/vip/clients.csv')).status, 200);
});

test('CSV of appointments: owner and sales only; CSV of registrations across campaigns: owner and editor only, with a Campaña column and a history line per campaign', async () => {
  const db = fixture();
  const appts = await call(db, 'sales@x.com', '/admin/api/leads/appointments.csv');
  assert.equal(appts.status, 200);
  const t = await bytes(appts);
  assert.match(t, /^Solicitada el,Horario,Tipo,Pieza,Nombre,/);
  assert.match(t, /Beto Cita/); assert.match(t, /Por confirmar/); assert.match(t, /Vender una pieza/);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/leads/appointments.csv')).status, 403);

  assert.equal((await call(db, 'sales@x.com', '/admin/api/campaigns/registrations.csv')).status, 403);
  const regs = await call(db, 'ed@x.com', '/admin/api/campaigns/registrations.csv');
  assert.equal(regs.status, 200);
  const r = await bytes(regs);
  assert.match(r, /^Campaña,Fecha,Nombre,WhatsApp,/);
  assert.match(r, /Black Friday,/);
  assert.match(r, /'=HYPERLINK/);
  const ev = db.raw.prepare(`SELECT field, new_value, actor FROM campaign_events WHERE campaign_id = 'cmp-001' AND field = 'registrations_exported'`).all();
  assert.equal(ev.length, 1);
  assert.equal(ev[0].actor, 'ed@x.com');
  // the existing per-campaign route still works and still takes the id
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001/registrations.csv')).status, 200);
});

test('Por responder: each role gets only the blocks it may open; waiting counts and upcoming appointments are real', async () => {
  const db = fixture();
  const get = async (who) => (await call(db, who, '/admin/api/clients/todo')).json();
  const owner = await get('boss@x.com');
  assert.deepEqual(owner.lists.sort(), ['appointments', 'consultas', 'registrations', 'vip']);
  assert.equal(owner.appointments.waiting, 1);
  assert.equal(owner.appointments.items[0].name, 'Beto Cita');
  assert.deepEqual(owner.appointments.upcoming.map((a) => a.name), ['Carla Confirmada']); // the past one is not "upcoming"
  assert.equal(owner.consultas.waiting, 1);
  assert.equal(owner.registrations.waiting, 1);
  assert.equal(owner.registrations.items[0].campaign, 'Black Friday');

  const sales = await get('sales@x.com');
  assert.deepEqual(sales.lists.sort(), ['appointments', 'consultas']);
  assert.equal(sales.registrations, undefined); assert.equal(sales.vip, undefined);
  const ed = await get('ed@x.com');
  assert.deepEqual(ed.lists.sort(), ['registrations', 'vip']);
  assert.equal(ed.appointments, undefined); assert.equal(ed.consultas, undefined);
  assert.equal((await send(db, 'sales@x.com', 'POST', '/admin/api/clients/todo', {})).status, 405);
});
