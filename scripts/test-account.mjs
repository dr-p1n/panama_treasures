// Gate for the customer account (3.0, step 3): the PIN is stored only as a keyed hash, lives 10 minutes, works once, locks after 5 wrong tries, is
// rate-limited per address; one single entry that never reveals whether an address has an account; an account exists only with e-mail proof + consent; the
// session stores only a hash and can be revoked.
//   node --test scripts/test-account.mjs        # npm run test:account
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import {
  CONSENT_VERSION, PIN_MAX_REQUESTS, PIN_MAX_TRIES, PIN_TTL_MS, buildPinMail, buildWelcomeMail, customerForToken, handleLogout, handleMe, hashPin, newPin, normEmail,
  normWhatsapp, readCookie, requestPin, verifyPin,
} from '../src/lib/account-logic.ts';

const NOW = 1_800_000_000_000;
const PEPPER = 'test-pepper-not-a-secret';
const EMAIL = 'cliente@example.com';
const REG = { name: 'Ana Prueba', whatsapp: '+507 6000-0000', consent: true };

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { raw, prepare: (sql) => stmt(sql) };
}

/** A fake mailer that remembers the last PIN it was asked to send. */
function mailer(status = 'sent') {
  const m = { sent: [], send: async (to, mail, pin) => { m.sent.push({ to, mail, pin }); return status; } };
  return m;
}
const ask = (db, m, over = {}) => requestPin({ email: EMAIL, db, pepper: PEPPER, now: NOW, send: m.send, ...over });
const verify = (db, pin, over = {}) => verifyPin({ email: EMAIL, pin, register: REG, db, pepper: PEPPER, now: NOW + 1000, ...over });

test('A  helpers: e-mail, WhatsApp, PIN shape, cookie', () => {
  assert.equal(normEmail('  Ana@Example.COM '), 'ana@example.com');
  assert.equal(normWhatsapp('+507 6731-3004'), '50767313004');
  assert.equal(normWhatsapp('123'), '');
  for (let i = 0; i < 200; i++) assert.match(newPin(), /^\d{6}$/);
  assert.equal(readCookie('a=1; pt_session=abc; b=2', 'pt_session'), 'abc');
  assert.equal(readCookie('', 'pt_session'), '');
  assert.match(buildPinMail('123456').text, /123456/);
});

test('B  register: PIN by mail, then the account exists with consent, version and date', async () => {
  const db = newDb(); const m = mailer();
  const r = await ask(db, m);
  assert.equal(r.status, 200);
  assert.equal(m.sent.length, 1);
  const v = await verify(db, m.sent[0].pin);
  assert.equal(v.status, 200);
  assert.ok(v.token);
  const c = db.raw.prepare('SELECT * FROM customers').get();
  assert.equal(c.email, EMAIL);
  assert.equal(c.whatsapp, '50760000000');
  assert.equal(c.consent_version, CONSENT_VERSION);
  assert.equal(Number(c.consent_on), NOW + 1000);
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM loyalty_events WHERE entity='customer' AND field='registered'").get().n, 1);
  assert.equal(JSON.stringify(db.raw.prepare('SELECT * FROM loyalty_events').all()).includes(EMAIL), false, 'the audit line holds no personal data');
});

test('C  no consent, no name or no WhatsApp: no account yet, and the same PIN finishes it once they are there', async () => {
  for (const reg of [{ ...REG, consent: false }, { ...REG, consent: 'true' }, { ...REG, name: ' ' }, { ...REG, whatsapp: '12' }, null]) {
    const db = newDb(); const m = mailer();
    await ask(db, m);
    const v = await verify(db, m.sent[0].pin, { register: reg });
    assert.equal(v.status, 400);
    assert.equal(v.body.error, 'registration_incomplete');
    assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM customers').get().n, 0);
    assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
    assert.equal((await verify(db, m.sent[0].pin)).status, 200, 'now with the data');
    assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM customers').get().n, 1);
  }
});

test('C2 asking for the data does not use up tries, but wrong PINs still lock it', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m);
  const good = m.sent[0].pin;
  const bad = good === '000000' ? '000001' : '000000';
  for (let i = 0; i < PIN_MAX_TRIES * 2; i++) assert.equal((await verify(db, good, { register: null })).body.error, 'registration_incomplete');
  for (let i = 0; i < PIN_MAX_TRIES; i++) assert.equal((await verify(db, bad)).status, 401);
  assert.equal((await verify(db, good)).status, 401, 'locked');
});

test('D  the PIN is stored only as a keyed hash', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m);
  const row = db.raw.prepare('SELECT * FROM login_codes').get();
  assert.notEqual(row.code_hash, m.sent[0].pin);
  assert.equal(row.code_hash, await hashPin(EMAIL, m.sent[0].pin, PEPPER));
  assert.notEqual(row.code_hash, await hashPin(EMAIL, m.sent[0].pin, 'other-pepper'), 'without the pepper the hash cannot be rebuilt');
});

test('E  one single entry: an address without an account gets the same mail and answer, and nothing says it is new without the PIN', async () => {
  const db = newDb(); const m = mailer();
  const r = await ask(db, m);
  assert.deepEqual([r.status, r.body], [200, { ok: true }]);
  assert.equal(m.sent.length, 1);
  const bad = m.sent[0].pin === '000000' ? '000001' : '000000';
  assert.equal((await verify(db, bad, { register: null })).body.error, 'invalid_pin');
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM customers').get().n, 0);
});

test('F  an existing account mails a PIN and logs in without asking for the registration again', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m); await verify(db, m.sent[0].pin);
  const m2 = mailer();
  await ask(db, m2, { now: NOW + 20 * 60_000 });
  assert.equal(m2.sent.length, 1);
  const v = await verify(db, m2.sent[0].pin, { register: null, now: NOW + 20 * 60_000 + 1000 });
  assert.equal(v.status, 200);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM customers').get().n, 1);
});

test('G  a wrong PIN is refused, and after the limit even the right one is', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m);
  const good = m.sent[0].pin;
  const bad = good === '000000' ? '000001' : '000000';
  for (let i = 0; i < PIN_MAX_TRIES; i++) assert.equal((await verify(db, bad)).status, 401);
  assert.equal((await verify(db, good)).status, 401, 'locked');
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM customers').get().n, 0);
});

test('H  a PIN works once and expires', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m);
  assert.equal((await verify(db, m.sent[0].pin)).status, 200);
  assert.equal((await verify(db, m.sent[0].pin)).status, 401, 'second use');
  const db2 = newDb(); const m2 = mailer();
  await ask(db2, m2);
  assert.equal((await verify(db2, m2.sent[0].pin, { now: NOW + PIN_TTL_MS + 1 })).status, 401, 'expired');
});

test('I  at most 3 PINs per address in 15 minutes, and the window moves on', async () => {
  const db = newDb(); const m = mailer();
  for (let i = 0; i < PIN_MAX_REQUESTS; i++) assert.equal((await ask(db, m)).status, 200);
  assert.equal((await ask(db, m)).status, 429);
  assert.equal((await ask(db, m, { email: 'otra@example.com' })).status, 200, 'another address is not affected');
  assert.equal((await ask(db, m, { now: NOW + 16 * 60_000 })).status, 200);
});

test('J  bad input and missing pieces fail closed', async () => {
  const db = newDb(); const m = mailer();
  assert.equal((await ask(db, m, { email: 'not-an-email' })).status, 400);
  assert.equal((await ask(db, m, { db: undefined })).status, 503);
  assert.equal((await ask(db, m, { pepper: undefined })).status, 503);
  assert.equal((await verify(db, '12345')).status, 400);
  assert.equal((await verify(db, '123456', { pepper: '' })).status, 503);
  const down = mailer('failed');
  assert.equal((await ask(newDb(), down)).status, 503, 'mail failure is reported, nothing leaks');
  assert.equal(m.sent.length, 0);
});

test('K  session: only a hash is stored; me works; logout revokes; expiry; anonymized customer', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m);
  const v = await verify(db, m.sent[0].pin);
  const row = db.raw.prepare('SELECT * FROM sessions').get();
  assert.notEqual(row.token_hash, v.token);
  assert.equal(JSON.stringify(row).includes(v.token), false);
  const me = await handleMe({ token: v.token, db, now: NOW + 5000 });
  assert.equal(me.status, 200);
  assert.equal(me.body.customer.email, EMAIL);
  assert.equal((await handleMe({ token: 'x'.repeat(43), db, now: NOW + 5000 })).status, 401);
  assert.equal((await handleMe({ token: '', db, now: NOW + 5000 })).status, 401);
  assert.equal(await customerForToken(db, v.token, NOW + 31 * 24 * 60 * 60_000), null, 'expired');
  db.raw.exec('UPDATE customers SET anonymized_at = 1');
  assert.equal(await customerForToken(db, v.token, NOW + 5000), null, 'anonymized (ARCO)');
  db.raw.exec('UPDATE customers SET anonymized_at = NULL');
  assert.equal((await handleLogout({ token: v.token, db, now: NOW + 6000 })).status, 200);
  assert.equal((await handleMe({ token: v.token, db, now: NOW + 7000 })).status, 401, 'revoked');
});

test('L  the points ledger cannot be edited or deleted (migration 0019)', async () => {
  const db = newDb(); const m = mailer();
  await ask(db, m); await verify(db, m.sent[0].pin);
  db.raw.exec("INSERT INTO points_ledger (customer_id, delta, reason, ref, created_by, created_at) VALUES (1, 25, 'ounce', 'ounce:1', 'system', 1)");
  assert.throws(() => db.raw.exec('UPDATE points_ledger SET delta = 999'), /solo inserciones/);
  assert.throws(() => db.raw.exec('DELETE FROM points_ledger'), /solo inserciones/);
  assert.throws(() => db.raw.exec("INSERT INTO points_ledger (customer_id, delta, reason, ref, created_by, created_at) VALUES (1, 25, 'ounce', 'ounce:1', 'system', 2)"), /UNIQUE/);
});

// ---- profile and e-mail change ----
import { confirmEmailChange, requestEmailChange, updateProfile } from '../src/lib/account-logic.ts';

async function signedIn(db, email = EMAIL) {
  const m = mailer();
  await requestPin({ email, db, pepper: PEPPER, now: NOW, send: m.send });
  const v = await verifyPin({ email, pin: m.sent[0].pin, register: REG, db, pepper: PEPPER, now: NOW + 1000 });
  return v.token;
}
const T1 = NOW + 5000;

test('M  the customer edits name and WhatsApp; bad data and no session are refused; the audit line has no personal data', async () => {
  const db = newDb(); const token = await signedIn(db);
  const ok = await updateProfile({ token, name: ' Ana  María ', whatsapp: '+507 6731-3004', db, now: T1 });
  assert.equal(ok.status, 200);
  const c = db.raw.prepare('SELECT name, whatsapp FROM customers').get();
  assert.deepEqual({ ...c }, { name: 'Ana María', whatsapp: '50767313004' });
  assert.equal((await updateProfile({ token, name: '', whatsapp: '50767313004', db, now: T1 })).status, 400);
  assert.equal((await updateProfile({ token, name: 'Ana', whatsapp: '12', db, now: T1 })).status, 400);
  assert.equal((await updateProfile({ token: 'x'.repeat(43), name: 'Ana', whatsapp: '50767313004', db, now: T1 })).status, 401);
  assert.equal(JSON.stringify(db.raw.prepare('SELECT * FROM loyalty_events').all()).includes('Ana'), false);
});

test('N  e-mail change: the PIN goes to the NEW address; with it the address changes and other sessions close', async () => {
  const db = newDb(); const token = await signedIn(db);
  const other = await verifyPin({ email: EMAIL, pin: '000000', db, pepper: PEPPER, now: T1 }); // no valid PIN: just proves a bad one fails
  assert.equal(other.status, 401);
  // a second session of the same customer (another device)
  const m2 = mailer();
  await requestPin({ email: EMAIL, db, pepper: PEPPER, now: NOW + 20 * 60_000, send: m2.send });
  const s2 = await verifyPin({ email: EMAIL, pin: m2.sent[0].pin, db, pepper: PEPPER, now: NOW + 20 * 60_000 + 1000 });
  const t2 = NOW + 21 * 60_000;
  const m = mailer();
  const r = await requestEmailChange({ token, newEmail: 'Nuevo@Example.com', db, pepper: PEPPER, now: t2, send: m.send });
  assert.equal(r.status, 200);
  assert.equal(m.sent[0].to, 'nuevo@example.com');
  assert.match(m.sent[0].mail.subject, /nuevo correo/);
  assert.equal(db.raw.prepare('SELECT email FROM customers').get().email, EMAIL, 'unchanged until confirmed');
  assert.equal((await confirmEmailChange({ token, newEmail: 'nuevo@example.com', pin: '000000', db, pepper: PEPPER, now: t2 + 1000 })).status, 401);
  const done = await confirmEmailChange({ token, newEmail: 'nuevo@example.com', pin: m.sent[0].pin, db, pepper: PEPPER, now: t2 + 2000 });
  assert.equal(done.status, 200);
  assert.equal(done.body.customer.email, 'nuevo@example.com');
  assert.equal(db.raw.prepare('SELECT email FROM customers').get().email, 'nuevo@example.com');
  assert.equal((await handleMe({ token, db, now: t2 + 3000 })).status, 200, 'this session stays');
  assert.equal((await handleMe({ token: s2.token, db, now: t2 + 3000 })).status, 401, 'the other session is closed');
  assert.equal(JSON.stringify(db.raw.prepare('SELECT * FROM loyalty_events').all()).includes('example.com'), false);
});

test('O  e-mail change fails closed: same address, taken address (quiet), no session, a PIN meant for another address, no PIN reuse', async () => {
  const db = newDb(); const token = await signedIn(db); await signedIn(db, 'otra@example.com');
  const m = mailer();
  const base = { token, db, pepper: PEPPER, now: T1, send: m.send };
  assert.equal((await requestEmailChange({ ...base, newEmail: EMAIL })).body.error, 'same_email');
  assert.equal((await requestEmailChange({ ...base, newEmail: 'nope' })).status, 400);
  assert.equal((await requestEmailChange({ ...base, newEmail: 'otra@example.com' })).status, 200, 'same answer for a taken address');
  assert.equal(m.sent.length, 0, 'and no mail goes there');
  assert.equal((await requestEmailChange({ ...base, token: 'x'.repeat(43), newEmail: 'z@example.com' })).status, 401);
  assert.equal((await confirmEmailChange({ token, newEmail: 'z@example.com', pin: '123456', db, pepper: PEPPER, now: T1 })).status, 401, 'no PIN was ever sent there');
  await requestEmailChange({ ...base, newEmail: 'z@example.com' });
  const pin = m.sent[0].pin;
  assert.equal((await confirmEmailChange({ token, newEmail: 'y@example.com', pin, db, pepper: PEPPER, now: T1 })).status, 401, 'a PIN sent to z cannot confirm y');
  assert.equal((await confirmEmailChange({ token, newEmail: 'z@example.com', pin, db, pepper: PEPPER, now: T1 })).status, 200);
  assert.equal((await confirmEmailChange({ token, newEmail: 'z@example.com', pin, db, pepper: PEPPER, now: T1 })).status, 401, 'a PIN works once');
});

test('P  e-mail change: the limit of 3 PINs per address also protects the new address; a lost race on the UNIQUE address answers taken', async () => {
  const db = newDb(); const token = await signedIn(db);
  const m = mailer();
  const base = { token, db, pepper: PEPPER, now: T1, send: m.send, newEmail: 'z@example.com' };
  for (let i = 0; i < PIN_MAX_REQUESTS; i++) assert.equal((await requestEmailChange(base)).status, 200);
  assert.equal((await requestEmailChange(base)).status, 429);
  // another customer takes z@example.com between the PIN and the confirmation
  const pin = m.sent[2].pin;
  const row = db.raw.prepare("SELECT id FROM login_codes WHERE email='z@example.com' ORDER BY id DESC LIMIT 1").get();
  assert.ok(row);
  await signedIn(db, 'other2@example.com');
  db.raw.exec("UPDATE customers SET email='z@example.com' WHERE email='other2@example.com'");
  const r = await confirmEmailChange({ token, newEmail: 'z@example.com', pin, db, pepper: PEPPER, now: T1 });
  assert.equal(r.status, 409);
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM customers WHERE email='z@example.com'").get().n, 1);
});

// ---- where the person goes after signing in ----
import { safeReturn } from '../src/lib/return-path.ts';

test('Q  after signing in the person goes back only to our own list or account screens', () => {
  for (const ok of ['/lista?c=abcde23456', '/cuenta/billetera', '/cuenta/puntos', '/cuenta/regalar', '/cuenta/listas', '/cuenta/listas?pieza=pt-001', '/cuenta/regalar?para=mi', '/cuenta/juego', '/cuenta/juego?g=3']) assert.equal(safeReturn(ok), ok);
  for (const no of ['https://evil.example', '//evil.example', '/\\evil.example', '/lista?c=abc', '/lista?c=abcde23456&x=1', '/cuenta/../admin', '/admin', 'javascript:alert(1)', '/cuenta/billetera\n', '', null, undefined]) {
    assert.equal(safeReturn(no), '', String(no));
  }
});

test('welcome: only the sign-in that creates the account asks for the e-mail, and the name is escaped', async () => {
  const db = newDb();
  const ask = async (now) => {
    const sent = [];
    await requestPin({ email: EMAIL, db, pepper: PEPPER, now, send: async (to, mail, pin) => { sent.push(pin); return 'sent'; } });
    return verifyPin({ email: EMAIL, pin: sent[0], register: REG, db, pepper: PEPPER, now: now + 1000 });
  };
  const first = await ask(NOW);
  assert.equal(first.created.email, EMAIL);
  assert.equal('created' in first.body, false); // never goes to the browser
  const again = await ask(NOW + 20 * 60_000);
  assert.equal(again.status, 200);
  assert.equal(again.created, undefined);
  const mail = buildWelcomeMail('<b>Ana</b>');
  assert.ok(mail.html.includes('&lt;b&gt;Ana') && !mail.html.includes('<b>'));
  assert.ok(mail.text.includes('https://panamatreasures.com/cuenta'));
});
