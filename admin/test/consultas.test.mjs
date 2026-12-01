import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { consultasCsv, countConsultas, parseConsultaPatch, presentConsulta } from '../src/lib/consultas.js';
import { contactLink } from '../public/admin/consultas-format.js';
import { allowedRoles } from '../src/lib/roles.js';
import { memoryDb } from './helpers.mjs';

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', 'Content-Type': 'application/json', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);

function fixture() {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  const ins = db.raw.prepare(`INSERT INTO consulta_shares (product, material, certainty, name, contact, lang, consent_at, consent_version, mail_team, sheet, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, 'v1', ?, ?, ?, ?)`);
  ins.run('quilate', 'oro', 'probable', 'Ana Prueba', '50760000000', 'es', 'sent', 'failed', 'new', 3000);
  ins.run('buril', 'reloj', '', '=HYPERLINK("x")', 'ana@example.com', 'en', 'skipped', 'skipped', 'new', 2000);
  ins.run('quilate', 'oro', 'documentada', 'Beto', '50761112222', 'es', 'sent', 'sent', 'closed', 1000);
  return db;
}

test('roles: consultations are owner and sales; an editor is refused on every method', async () => {
  for (const p of ['/admin/api/consultas', '/admin/api/consultas/7', '/admin/api/consultas/export']) assert.deepEqual(allowedRoles('GET', p), ['owner', 'sales']);
  const db = fixture();
  for (const [method, path] of [['GET', '/admin/api/consultas'], ['GET', '/admin/api/consultas/export'], ['PATCH', '/admin/api/consultas/1'], ['DELETE', '/admin/api/consultas/1']]) {
    const res = await call(db, 'ed@x.com', path, { method, body: method === 'PATCH' ? JSON.stringify({ status: 'closed' }) : undefined });
    assert.equal(res.status, 403, `${method} ${path}`);
  }
  assert.equal((await call(db, 'sales@x.com', '/admin/api/consultas')).status, 200);
});

test('list: newest first with counts; the screen is in the tabs of owner and sales only', async () => {
  const db = fixture();
  const out = await (await call(db, 'sales@x.com', '/admin/api/consultas')).json();
  assert.deepEqual(out.consultas.map((c) => c.id), [1, 2, 3]);
  assert.deepEqual(out.counts, { new: 2, contacted: 0, closed: 1, total: 3 });
  assert.equal(out.consultas[0].sheet, 'failed');
  assert.ok((await (await call(db, 'sales@x.com', '/admin/api/me')).json()).tabs.includes('consultas'));
  assert.equal((await (await call(db, 'ed@x.com', '/admin/api/me')).json()).tabs.includes('consultas'), false);
});

test('patch: only the status moves; who and when are recorded; "new" clears them; junk is refused', async () => {
  const db = fixture();
  const patch = (id, body) => call(db, 'sales@x.com', `/admin/api/consultas/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  const ok = await (await patch(1, { status: 'contacted' })).json();
  assert.deepEqual([ok.consulta.status, ok.consulta.handledBy], ['contacted', 'sales@x.com']);
  assert.ok(ok.consulta.handledAt > 0);
  const back = await (await patch(1, { status: 'new' })).json();
  assert.deepEqual([back.consulta.status, back.consulta.handledBy, back.consulta.handledAt], ['new', null, null]);
  assert.equal((await patch(1, { status: 'archived' })).status, 400);
  assert.equal((await patch(1, { status: 'closed', name: 'Otro' })).status, 400); // the person's words are never edited
  assert.equal((await patch(99, { status: 'closed' })).status, 404);
  assert.equal(db.raw.prepare(`SELECT name FROM consulta_shares WHERE id = 1`).get().name, 'Ana Prueba');
});

test('delete: one row goes (ARCO), the log names who and which row but never what it said', async () => {
  const db = fixture();
  const logged = []; const real = console.log; console.log = (m) => logged.push(String(m));
  try {
    assert.equal((await call(db, 'sales@x.com', '/admin/api/consultas/2', { method: 'DELETE' })).status, 200);
    assert.equal((await call(db, 'sales@x.com', '/admin/api/consultas/2', { method: 'DELETE' })).status, 404);
  } finally { console.log = real; }
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM consulta_shares`).get().n, 2);
  const line = logged.find((l) => l.includes('consultas.deleted'));
  assert.ok(line && line.includes('sales@x.com'));
  assert.ok(!line.includes('ana@example.com') && !line.includes('HYPERLINK'));
});

test('export: a CSV with BOM and CRLF, formulas neutralised, readable labels; the download is logged with who and how many, not what', async () => {
  const db = fixture();
  const logged = []; const real = console.log; console.log = (m) => logged.push(String(m));
  let res;
  try { res = await call(db, 'boss@x.com', '/admin/api/consultas/export'); } finally { console.log = real; }
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.match(res.headers.get('content-disposition'), /consultas\.csv/);
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'a BOM, so Excel reads the accents');
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  assert.ok(text.startsWith('\ufeffFecha,Producto'));
  assert.ok(text.includes('\r\n'));
  assert.ok(text.includes(`"'=HYPERLINK(""x"")"`) || text.includes("'=HYPERLINK"));
  assert.ok(text.includes('Quilate') && text.includes('Probable') && text.includes('Falló'));
  const line = logged.find((l) => l.includes('consultas.exported'));
  assert.ok(line.includes('"count":3'));
  assert.ok(!line.includes('Ana Prueba') && !line.includes('5076'));
});

test('summary: consultas.new counts unanswered ones for owner and sales, and is absent for an editor', async () => {
  const db = fixture();
  assert.deepEqual((await (await call(db, 'sales@x.com', '/admin/api/summary')).json()).consultas, { new: 2 });
  assert.equal('consultas' in (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()), false);
});

test('pure helpers: patch parsing, counts, presentation, contact links', () => {
  assert.deepEqual(parseConsultaPatch({ status: 'closed' }), { status: 'closed' });
  assert.equal(parseConsultaPatch(null).err.status, 400);
  assert.deepEqual(countConsultas([{ status: 'new' }, { status: 'closed' }, { status: 'x' }]), { new: 1, contacted: 0, closed: 1, total: 3 });
  assert.equal(presentConsulta({ id: 1, handled_by: undefined }).handledBy, null);
  assert.deepEqual(contactLink('50760000000'), { href: 'https://wa.me/50760000000', label: 'WhatsApp 50760000000' });
  assert.deepEqual(contactLink('ana@example.com'), { href: 'mailto:ana@example.com', label: 'ana@example.com' });
  assert.equal(contactLink('javascript:alert(1)').href, null);
  assert.equal(consultasCsv([]).startsWith('﻿Fecha'), true);
});
