import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { csvCell, registrationsCsv } from '../src/lib/registrations.js';
import { campaignEventText } from '../public/admin/campaigns-format.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor')`);
  await send(db, 'ed@x.com', 'POST', '/admin/api/campaigns', { slug: 'black-friday', titleEs: 'Black Friday' });
  const add = db.raw.prepare(`INSERT INTO campaign_registrations (campaign_id, name, whatsapp, email, message, lang, consent_at, consent_version, created_at) VALUES ('cmp-001', ?, ?, ?, ?, ?, ?, 'v1', ?)`);
  add.run('Ana Pérez', '50761234567', 'ana@x.com', 'Busco un Rolex', 'es', T0 + 1000, T0 + 1000);
  add.run('=HYPERLINK("http://evil")', '50769999999', '', 'dice "hola", ok', 'en', T0 + 2000, T0 + 2000);
  return db;
}
const events = (db) => db.raw.prepare(`SELECT field, old_value, new_value, actor FROM campaign_events WHERE campaign_id = 'cmp-001' AND field LIKE 'registration%' ORDER BY id`).all().map((r) => ({ ...r }));

test('the form settings save, are logged per field, and a switch round-trips as a boolean', async () => {
  const db = await fixture();
  const { campaign } = await (await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001')).json();
  assert.equal(campaign.formEnabled, false);
  const r = await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', {
    formEnabled: true, formAskEmail: true, formHeadingEs: 'Acceso anticipado', formHeadingEn: 'Early access', expectedUpdatedAt: campaign.updatedAt,
  });
  assert.equal(r.status, 200);
  const R = await r.json();
  assert.deepEqual(R.changed.sort(), ['formAskEmail', 'formEnabled', 'formHeadingEn', 'formHeadingEs']);
  assert.equal(R.campaign.formEnabled, true);
  assert.equal(R.campaign.formAskMessage, false);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001', { formEnabled: 'yes' })).status, 400);
});

test('registrations: owner and editor see them, newest first, with counts; sales never', async () => {
  const db = await fixture();
  assert.equal((await call(db, 'sales@x.com', '/admin/api/campaigns/cmp-001/registrations')).status, 403);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/campaigns/cmp-001/registrations.csv')).status, 403);
  const out = await (await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001/registrations')).json();
  assert.deepEqual(out.registrations.map((r) => r.id), [2, 1]);
  assert.deepEqual(out.counts, { new: 2, contacted: 0, closed: 0, total: 2 });
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-009/registrations')).status, 404);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/nope/registrations')).status, 404);
});

test('a status change records who and when, logs one event without personal data, and a repeat is a no-op', async () => {
  const db = await fixture();
  const r = await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/1', { status: 'contacted' });
  assert.equal(r.status, 200);
  const { registration } = await r.json();
  assert.equal(registration.status, 'contacted');
  assert.equal(registration.handledBy, 'ed@x.com');
  assert.ok(registration.handledAt > 0);
  await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/1', { status: 'contacted' });
  assert.deepEqual(events(db), [{ field: 'registration_status', old_value: '{"id":1,"status":"new"}', new_value: '{"id":1,"status":"contacted"}', actor: 'ed@x.com' }]);
  const back = await (await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/1', { status: 'new' })).json();
  assert.equal(back.registration.handledBy, null);
  assert.equal(events(db).length, 2);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/1', { status: 'done' })).status, 400);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/1', { status: 'closed', name: 'X' })).status, 400);
  assert.equal((await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/99', { status: 'closed' })).status, 404);
  // a registration is not an edit of the page: the campaign's version and the "unpublished changes" marker do not move
  const before = db.raw.prepare(`SELECT updated_at FROM campaigns WHERE id = 'cmp-001'`).get().updated_at;
  await send(db, 'ed@x.com', 'PATCH', '/admin/api/campaigns/cmp-001/registrations/2', { status: 'closed' });
  assert.equal(db.raw.prepare(`SELECT updated_at FROM campaigns WHERE id = 'cmp-001'`).get().updated_at, before);
});

test('deleting a registration (ARCO) removes the row, logs that it happened, and keeps the name out of the log', async () => {
  const db = await fixture();
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001/registrations/1', { method: 'DELETE' })).status, 200);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM campaign_registrations`).get().n, 1);
  assert.deepEqual(events(db), [{ field: 'registration_deleted', old_value: '{"id":1}', new_value: null, actor: 'ed@x.com' }]);
  assert.equal((await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001/registrations/1', { method: 'DELETE' })).status, 404);
  const all = JSON.stringify(db.raw.prepare(`SELECT * FROM campaign_events`).all());
  for (const secret of ['Ana', '5076123', 'ana@x.com', 'Rolex']) assert.ok(!all.includes(secret), `${secret} leaked into the events`);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/campaigns/cmp-001/registrations/2', { method: 'DELETE' })).status, 403);
  assert.equal((await worker.fetch(new Request('http://localhost:8788/admin/api/campaigns/cmp-001/registrations/2', { method: 'DELETE', headers: { 'X-Dev-Email': 'ed@x.com' } }), { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db })).status, 403, 'a write without the header is refused');
});

test('the CSV: Excel-ready, Spanish headers, formulas and quotes made safe, one export event', async () => {
  const db = await fixture();
  const res = await call(db, 'ed@x.com', '/admin/api/campaigns/cmp-001/registrations.csv');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/csv/);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="registros-black-friday\.csv"/);
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'a BOM, so Excel reads the accents');
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  assert.ok(text.startsWith('﻿Fecha,Nombre,WhatsApp'));
  const lines = text.trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes(`"'=HYPERLINK(""http://evil"")"`), 'a leading = is turned into text');
  assert.ok(lines[1].includes('"dice ""hola"", ok"'));
  assert.ok(lines[2].includes('Ana Pérez'));
  assert.deepEqual(events(db), [{ field: 'registrations_exported', old_value: null, new_value: '{"count":2}', actor: 'ed@x.com' }]);
});

test('csvCell and the history lines', () => {
  assert.equal(csvCell('+507 6123'), "'+507 6123");
  assert.equal(csvCell('-5'), "'-5");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell(null), '');
  assert.equal(registrationsCsv([]), '﻿Fecha,Nombre,WhatsApp,Correo,Mensaje,Idioma,Estado,Consentimiento,Versión del texto,Atendido por,Atendido el\r\n');
  assert.equal(campaignEventText({ field: 'titleEs' }), 'cambió el título (ES)');
  assert.equal(campaignEventText({ field: 'formHeadingEn' }), 'cambió el título del formulario (EN)');
  assert.equal(campaignEventText({ field: 'formEnabled', new: true }), 'cambió el formulario de registro: activado');
  assert.equal(campaignEventText({ field: 'startsAt' }), 'cambió la fecha de inicio');
  assert.equal(campaignEventText({ field: 'registration_status', old: { status: 'new' }, new: { status: 'contacted' } }), 'pasó un registro de Nuevo a Contactado');
  assert.equal(campaignEventText({ field: 'registration_deleted' }), 'eliminó un registro');
  assert.equal(campaignEventText({ field: 'registrations_exported', new: { count: 3 } }), 'descargó los registros (3)');
  assert.equal(campaignEventText({ field: 'pieces' }), 'cambió las piezas');
  assert.equal(campaignEventText({ field: 'somethingNew' }), 'cambió somethingNew');
});
