// Gate for "Comparte tu pieza": what a visitor may type, saving to D1 first, the three copies sent afterwards, and that
// nothing identifying is stored. Against a real SQLite with every migration applied (the same schema D1 has). No Next, no network.
//   A  parse  B  save, repeats, honeypot, cap  C  failures never leak  D  copies (mail, Sheet) and their statuses
//   E  Sheet safety  F  nothing identifying stored; vocab matches the engine's rubric
//
//   node --test scripts/test-consulta-share.mjs        # npm run test:consulta-share
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import {
  CONSENT_VERSION, MATERIALS, RATE_PER_MINUTE, bodyTooLarge, clientMail, handleShare, notifyAll, parseShare, sheetRow, sheetSafe, teamMail,
} from '../src/lib/consulta-logic.ts';

const T = 1_800_000_000_000;

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
  });
  return { prepare: (sql) => stmt(sql), raw };
}
const quilate = (over = {}) => ({ product: 'quilate', material: 'oro', certainty: 'probable', name: 'Ana Pérez', contact: '+507 6123-4567', consent: true, lang: 'es', ...over });
const buril = (over = {}) => ({ product: 'buril', material: 'reloj', name: 'Luis Gómez', contact: 'Luis@Example.com', consent: true, lang: 'es', ...over });

test('A: a valid Quilate and a valid Buril share parse; a number is stored as digits, an e-mail in lower case', () => {
  const q = parseShare(quilate());
  assert.equal(q.ok, true);
  assert.equal(q.value.contact, '50761234567');
  assert.equal(q.value.certainty, 'probable');
  const b = parseShare(buril({ certainty: 'documentada' }));
  assert.equal(b.ok, true);
  assert.equal(b.value.contact, 'luis@example.com');
  assert.equal(b.value.certainty, '', 'Buril has no certainty level, whatever is posted');
});

test('A: bad input is refused with a code per field, never the value; consent is required', () => {
  const r = parseShare({ product: 'x', material: 'oro', name: 'A', contact: 'abc', consent: false });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.fields).sort(), ['consent', 'contact', 'name', 'product']);
  assert.equal(parseShare(quilate({ consent: 'true' })).ok, false, 'consent must be the boolean true');
  assert.equal(parseShare(quilate({ material: 'reloj' })).ok, false, 'a Buril material is not valid for Quilate');
  assert.equal(parseShare(quilate({ certainty: '' })).ok, false, 'Quilate needs its certainty level');
  assert.equal(parseShare(quilate({ contact: '123' })).ok, false);
  assert.equal(parseShare(null).ok, false);
});

test('B: the row is saved with the consent record; the reply reports a new row', async () => {
  const db = newDb();
  const r = await handleShare({ body: quilate(), db, now: T });
  assert.equal(r.status, 200);
  assert.equal(r.saved.id, 1);
  const row = db.raw.prepare('SELECT * FROM consulta_shares').get();
  assert.equal(row.product, 'quilate');
  assert.equal(row.contact, '50761234567');
  assert.equal(row.consent_at, T);
  assert.equal(row.consent_version, CONSENT_VERSION);
  assert.equal(row.mail_team, 'pending');
});

test('B: the same contact and product within 24 h is a quiet success that stores nothing; after 24 h it is stored', async () => {
  const db = newDb();
  await handleShare({ body: quilate(), db, now: T });
  const again = await handleShare({ body: quilate({ name: 'Otra' }), db, now: T + 1000 });
  assert.equal(again.status, 200);
  assert.equal(again.saved, undefined);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM consulta_shares').get().n, 1);
  const other = await handleShare({ body: buril({ contact: '+507 6123-4567' }), db, now: T + 2000 });
  assert.ok(other.saved, 'the same person may share a piece with the other engine');
  const later = await handleShare({ body: quilate(), db, now: T + 25 * 3600_000 });
  assert.ok(later.saved);
});

test('B: a filled honeypot is a quiet success that stores nothing', async () => {
  const db = newDb();
  const r = await handleShare({ body: quilate({ website: 'http://spam' }), db, now: T });
  assert.equal(r.status, 200);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM consulta_shares').get().n, 0);
});

test('B: the per-minute cap holds, and frees up a minute later', async () => {
  const db = newDb();
  for (let i = 0; i < RATE_PER_MINUTE; i++) {
    const r = await handleShare({ body: quilate({ contact: `5076000${String(1000 + i)}` }), db, now: T });
    assert.equal(r.status, 200);
  }
  const over = await handleShare({ body: quilate({ contact: '50769999999' }), db, now: T + 1 });
  assert.equal(over.status, 429);
  const after = await handleShare({ body: quilate({ contact: '50769999999' }), db, now: T + 61_000 });
  assert.equal(after.status, 200);
});

test('C: no database, a database error or an oversize body never leaks detail', async () => {
  assert.equal((await handleShare({ body: quilate(), db: undefined, now: T })).status, 503);
  const broken = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('SQLITE secret detail'); }, first: async () => null }) }) };
  const r = await handleShare({ body: quilate(), db: broken, now: T });
  assert.equal(r.status, 503);
  assert.equal(JSON.stringify(r).includes('secret'), false);
  assert.equal(bodyTooLarge('x'.repeat(5000)), true);
  assert.equal(bodyTooLarge('x'.repeat(100)), false);
});

const okFetch = (log) => async (url, init) => { log.push({ url, init }); return { ok: true }; };
const share = (o = {}) => parseShare(quilate(o)).value;

test('D: with nothing configured every copy is skipped and nothing is sent', async () => {
  const log = [];
  const out = await notifyAll({ fetch: okFetch(log) }, share(), T);
  assert.deepEqual(out, { mailTeam: 'skipped', mailClient: 'skipped', sheet: 'skipped' });
  assert.equal(log.length, 0);
});

test('D: team notice goes to that product\'s address, the client confirmation only when the contact is an e-mail', async () => {
  const log = [];
  const n = { resendKey: 'k', from: 'Panama Treasures <x@example.test>', notify: { quilate: 'daniel@example.test', buril: 'dario@example.test' }, fetch: okFetch(log) };
  const a = await notifyAll(n, share(), T); // a phone number: team only
  assert.deepEqual(a, { mailTeam: 'sent', mailClient: 'skipped', sheet: 'skipped' });
  assert.deepEqual(JSON.parse(log[0].init.body).to, ['daniel@example.test']);
  log.length = 0;
  const b = await notifyAll(n, parseShare(buril()).value, T); // an e-mail: both
  assert.deepEqual(b, { mailTeam: 'sent', mailClient: 'sent', sheet: 'skipped' });
  assert.deepEqual(log.map((l) => JSON.parse(l.init.body).to[0]), ['dario@example.test', 'luis@example.com']);
  assert.equal(log[0].init.headers.authorization, 'Bearer k');
});

test('D: the client confirmation carries Reply-To when configured; the team notice never does', async () => {
  const log = [];
  const n = { resendKey: 'k', from: 'Panama Treasures <x@example.test>', replyTo: 'equipo@example.test', notify: { buril: 'dario@example.test' }, fetch: okFetch(log) };
  await notifyAll(n, parseShare(buril()).value, T);
  const [team, client] = log.map((l) => JSON.parse(l.init.body));
  assert.equal(team.reply_to, undefined);
  assert.equal(client.reply_to, 'equipo@example.test');
  const log2 = [];
  await notifyAll({ ...n, replyTo: undefined, fetch: okFetch(log2) }, parseShare(buril()).value, T);
  assert.equal(JSON.parse(log2[1].init.body).reply_to, undefined);
});

test('D: a provider failure or a throw is a status, never an exception, and the other channels still run', async () => {
  const n = {
    resendKey: 'k', from: 'f', notify: { quilate: 't@example.test' }, sheetWebhook: 'https://example.test/hook',
    fetch: async (url) => { if (url.includes('resend')) throw new Error('down'); return { ok: false }; },
  };
  assert.deepEqual(await notifyAll(n, share(), T), { mailTeam: 'failed', mailClient: 'skipped', sheet: 'failed' });
});

// What the Apps Script really sends back: JSON in the body, HTTP 200 whether it wrote the row or refused it.
const sheetFetch = (log, reply, ok = true) => async (url, init) => { log.push({ url, init }); return { ok, text: async () => reply }; };
const sheetOf = async (reply, ok) => (await notifyAll({ sheetWebhook: 'https://example.test/hook', sheetToken: 'tok', fetch: sheetFetch([], reply, ok) }, share(), T)).sheet;

test('D: the Sheet counts as sent only when the Apps Script confirms with ok:true, not on any HTTP 200', async () => {
  assert.equal(await sheetOf('{"ok":true}'), 'sent');
  assert.equal(await sheetOf('{"ok":false,"error":"forbidden"}'), 'failed', 'wrong token: 200 but the row was refused');
  assert.equal(await sheetOf('{"ok":false,"error":"invalid"}'), 'failed');
  assert.equal(await sheetOf('<!doctype html><html>Sign in</html>'), 'failed', 'a non-public deployment answers with a sign-in page');
  assert.equal(await sheetOf(''), 'failed');
  assert.equal(await sheetOf('null'), 'failed');
  assert.equal(await sheetOf('{"ok":"true"}'), 'failed', 'only the boolean true counts');
  assert.equal(await sheetOf('{"ok":true}', false), 'failed', 'an HTTP error is a failure whatever the body says');
  const noBody = { sheetWebhook: 'https://example.test/hook', fetch: async () => ({ ok: true }) };
  assert.equal((await notifyAll(noBody, share(), T)).sheet, 'failed', 'no readable reply is not a confirmation');
});

test('D: the Sheet call carries the shared token and the six columns, and nothing else', async () => {
  const log = [];
  const n = { sheetWebhook: 'https://example.test/hook', sheetToken: 'tok', fetch: sheetFetch(log, '{"ok":true}') };
  assert.deepEqual(await notifyAll(n, share(), T), { mailTeam: 'skipped', mailClient: 'skipped', sheet: 'sent' });
  const body = JSON.parse(log[0].init.body);
  assert.deepEqual(Object.keys(body).sort(), ['certainty', 'contact', 'date', 'material', 'name', 'product', 'token']);
  assert.equal(body.token, 'tok');
  assert.equal(body.contact, '50761234567');
});

test('E: Sheet cells that start with = + - @ are stored as text; the row carries the Panama date', () => {
  for (const v of ['=SUM(A1)', '+1', '-1', '@x', '\tx']) assert.equal(sheetSafe(v).startsWith("'"), true, v);
  assert.equal(sheetSafe('Ana'), 'Ana');
  const row = sheetRow(share({ name: '=HYPERLINK("x")' }), T);
  assert.equal(row.name.startsWith("'"), true);
  assert.equal(row.product, 'Quilate');
  assert.match(row.date, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.equal(row.date, new Date(T - 5 * 3600_000).toISOString().replace('T', ' ').slice(0, 16));
});

test('E: mail bodies escape what the visitor typed and promise no value', () => {
  const m = teamMail(share({ name: '<script>x</script>' }), 'a@example.test');
  assert.equal(m.html.includes('<script>'), false);
  const c = clientMail(parseShare(buril()).value);
  assert.equal(/\$|USD|precio|descuento|oferta|cotizaci/i.test(c.text), false);
  assert.equal(clientMail(share()), null, 'a phone number gets no e-mail');
});

test('F: nothing identifying is stored beyond what the person typed (no IP, no browser, no user agent)', () => {
  const cols = newDb().raw.prepare("SELECT name FROM pragma_table_info('consulta_shares')").all().map((r) => r.name);
  for (const c of cols) assert.equal(/ip|agent|browser|device|fingerprint|referer/i.test(c), false, c);
});

test('F: Quilate\'s choices mirror the engine\'s rubric', () => {
  const rubric = JSON.parse(readFileSync(join(REPO, 'src/data/consulta-rubric.json'), 'utf8'));
  assert.deepEqual(MATERIALS.quilate.map((m) => m.key), rubric.quilate.materials.map((m) => m.key));
  assert.deepEqual(MATERIALS.buril.map((m) => m.key).sort(), Object.keys(rubric.buril).sort());
});
