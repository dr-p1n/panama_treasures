import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseClient } from '../src/lib/vip.js';
import { EMAIL_CONSENT_VERSION, MAX_PER_SEND, announcementMail, emailColumns, inviteMail, isEmailable, maskEmail, newToken, parseAnnouncement, sendMail, unsubscribeLink, oneClickLink, TOKEN_RE } from '../src/lib/vip-email.js';
import { handleUnsubscribe } from '../../src/lib/vip-email-logic.ts';
import { memoryDb } from './helpers.mjs';

const KEYS = { RESEND_API_KEY: 'k-test', VIP_MAIL_FROM: 'Panama Treasures <vip@example.test>' };
const call = (db, email, path, init = {}, env = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, ...env },
);
const post = (db, path, body, env) => call(db, 'boss@x.com', path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);
const patch = (db, path, body) => call(db, 'boss@x.com', path, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fixture = () => {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('boss@x.com','owner'), ('sales@x.com','sales')`);
  return db;
};
// A new client now needs a WhatsApp number and a consent note (staging rules); every call gets its own number (an empty one means "any").
let phoneSeq = 0;
const newClient = async (db, over = {}) => {
  const whatsapp = over.whatsapp || `+507 6000-${String(1000 + phoneSeq++)}`;
  return (await (await post(db, '/admin/api/vip/clients', { name: 'Ana Pérez', consentNote: 'Lo pidió por WhatsApp', email: 'ana@example.test', emailConsent: true, ...over, whatsapp })).json()).client;
};
const row = (db, id) => db.raw.prepare('SELECT * FROM vip_clients WHERE id = ?').get(id);

/** Replace global fetch for one test; records the calls. */
async function withFetch(impl, fn) {
  const real = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init, body: init?.body ? JSON.parse(init.body) : null }); return impl(url, init); };
  try { await fn(calls); } finally { globalThis.fetch = real; }
}
const ok = () => ({ ok: true });

test('parseClient: an e-mail must look like one, is lower-cased, and consent needs an address', () => {
  assert.equal(parseClient({ name: 'Ana', email: 'no-es-un-correo' }).err.fields.email, 'invalid');
  assert.equal(parseClient({ name: 'Ana', email: 'a b@x.com' }).err.fields.email, 'invalid');
  assert.equal(parseClient({ name: 'Ana', emailConsent: 'si' }).err.fields.emailConsent, 'invalid');
  assert.equal(parseClient({ name: 'Ana', emailConsent: true }).err.fields.email, 'required_for_consent');
  const d = parseClient({ name: 'Ana', email: ' Ana@Example.TEST ', emailConsent: true });
  assert.equal(d.email, 'ana@example.test');
  assert.equal(d.emailConsent, true);
});

test('consent rules: recorded once with the date and wording version, kept when other fields change, ended by an opt-out until recorded again', () => {
  const today = '2026-11-26';
  const first = emailColumns({}, { email: 'a@x.com', emailConsent: true }, today);
  assert.deepEqual([first.email_consent_on, first.email_consent_version, first.email_optout_at], [today, EMAIL_CONSENT_VERSION, null]);
  assert.match(first.email_token, TOKEN_RE);
  // saving again later does not move the date
  const later = emailColumns({ email: 'a@x.com', email_consent_on: today, email_consent_version: 'v1', email_optout_at: null, email_token: first.email_token }, { email: 'a@x.com', emailConsent: true }, '2026-12-30');
  assert.equal(later.email_consent_on, today);
  assert.equal(later.email_token, first.email_token);
  // opted out: unticked form saves keep the opt-out; ticking records a fresh consent and clears it
  const out = { email: 'a@x.com', email_consent_on: today, email_consent_version: 'v1', email_optout_at: 99, email_token: first.email_token };
  assert.equal(emailColumns(out, { emailConsent: false }, '2027-01-02').email_optout_at, 99);
  const again = emailColumns(out, { emailConsent: true }, '2027-01-02');
  assert.deepEqual([again.email_consent_on, again.email_optout_at], ['2027-01-02', null]);
  // no address, no consent
  assert.equal(emailColumns({ ...out, email_optout_at: null }, { email: '' }, today).email_consent_on, null);
  assert.equal(isEmailable({ email: 'a@x.com', email_consent_on: today, email_token: 'x', email_optout_at: null }), true);
  assert.equal(isEmailable({ email: 'a@x.com', email_consent_on: today, email_token: 'x', email_optout_at: 5 }), false);
  assert.equal(isEmailable({ email: '', email_consent_on: today, email_token: 'x' }), false);
  assert.equal(isEmailable({ email: 'a@x.com', email_consent_on: null, email_token: 'x' }), false);
});

test('a client with consent gets a token and a consent record; the history has ids and words only', async () => {
  const db = fixture();
  const c = await newClient(db);
  assert.equal(c.emailable, true);
  assert.equal(c.emailConsentVersion, EMAIL_CONSENT_VERSION);
  assert.match(row(db, c.id).email_token, TOKEN_RE);
  const events = db.raw.prepare('SELECT field FROM vip_client_events WHERE client_id = ? ORDER BY id').all(c.id).map((e) => e.field);
  assert.deepEqual(events, ['created', 'email_consent_recorded']);
  assert.equal(JSON.stringify(db.raw.prepare('SELECT * FROM vip_client_events').all()).includes('ana@example.test'), false);
  const none = await newClient(db, { name: 'Sin Correo', email: '', emailConsent: false });
  assert.equal(none.emailable, false);
});

test('the e-mails carry the link, the opt-out link and the one-click header, in Spanish and English', () => {
  const client = { name: 'Ana Pérez', email: 'ana@example.test', email_token: 'abcdefghijkmnpqrstuvwxy2' };
  const m = inviteMail(client, 'https://panamatreasures.com/vip#t=ABCD');
  assert.equal(m.to, 'ana@example.test');
  assert.match(m.text, /https:\/\/panamatreasures\.com\/vip#t=ABCD/);
  assert.match(m.text, /Hola Ana Pérez/); assert.match(m.text, /Hello Ana Pérez/);
  assert.ok(m.text.includes(unsubscribeLink(client.email_token)));
  assert.deepEqual(m.headers, { 'List-Unsubscribe': `<${oneClickLink(client.email_token)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  assert.ok(m.html.includes('<p>'));
  const a = announcementMail(client, { subject: 'Nuevas piezas', bodyEs: 'Hay piezas nuevas.<script>', bodyEn: '', linkUrl: 'https://panamatreasures.com/catalog' });
  assert.match(a.text, /Nuevas piezas|Hay piezas nuevas/);
  assert.equal(a.html.includes('<script>'), false); // the team's text is escaped
  assert.equal(a.text.includes('Hello'), false);
  assert.equal(maskEmail('ana.perez@gmail.com'), 'a•••@gmail.com');
});

test('sendMail: skipped without a key, sent on 2xx, failed on an error or a throw', async () => {
  const m = { to: 'a@x.com', subject: 's', text: 't', html: 'h', headers: {} };
  assert.equal(await sendMail({}, m), 'skipped');
  assert.equal(await sendMail({ RESEND_API_KEY: 'k' }, m), 'skipped');
  assert.equal(await sendMail(KEYS, m, async () => ({ ok: true })), 'sent');
  assert.equal(await sendMail(KEYS, m, async () => ({ ok: false })), 'failed');
  assert.equal(await sendMail(KEYS, m, async () => { throw new Error('net'); }), 'failed');
});

test('an invitation with sendEmail goes by e-mail only to a client who may be e-mailed; without a key it is skipped; a failure never loses the link', async () => {
  const db = fixture();
  const c = await newClient(db);
  await withFetch(ok, async (calls) => {
    const out = await (await post(db, '/admin/api/vip/invites', { clientId: c.id, sendEmail: true }, KEYS)).json();
    assert.equal(out.email, 'sent');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.equal(calls[0].init.headers.authorization, 'Bearer k-test');
    assert.deepEqual(calls[0].body.to, ['ana@example.test']);
    assert.ok(calls[0].body.text.includes(out.link));
    assert.equal(calls[0].body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  });
  // not requested: nothing is sent
  await withFetch(ok, async (calls) => {
    const out = await (await post(db, '/admin/api/vip/invites', { clientId: c.id }, KEYS)).json();
    assert.equal(out.email, 'not_requested'); assert.equal(calls.length, 0);
  });
  // no key configured
  await withFetch(ok, async (calls) => {
    const out = await (await post(db, '/admin/api/vip/invites', { clientId: c.id, sendEmail: true }, {})).json();
    assert.equal(out.email, 'skipped'); assert.equal(calls.length, 0); assert.ok(out.link);
  });
  // provider down: the invite and the link still exist
  await withFetch(() => ({ ok: false }), async () => {
    const out = await (await post(db, '/admin/api/vip/invites', { clientId: c.id, sendEmail: true }, KEYS)).json();
    assert.equal(out.email, 'failed'); assert.ok(out.link);
  });
  // a client with no consent is never e-mailed
  const nc = await newClient(db, { name: 'Sin Consentimiento', email: 'nc@example.test', emailConsent: false });
  await withFetch(ok, async (calls) => {
    const out = await (await post(db, '/admin/api/vip/invites', { clientId: nc.id, sendEmail: true }, KEYS)).json();
    assert.equal(out.email, 'not_allowed'); assert.equal(calls.length, 0);
  });
  const log = db.raw.prepare('SELECT kind, status, client_id FROM vip_email_log ORDER BY id').all().map((r) => ({ ...r }));
  assert.deepEqual(log, [{ kind: 'invite', status: 'sent', client_id: c.id }, { kind: 'invite', status: 'failed', client_id: c.id }]);
  assert.equal(JSON.stringify(db.raw.prepare('SELECT * FROM vip_email_log').all()).includes('example.test'), false); // the staff actor is logged, a client's address never is
});

const ann = (over = {}) => ({ batch: 'batch-0001-aaaa', subject: 'Nuevas piezas', bodyEs: 'Hay piezas nuevas en el catálogo.', bodyEn: '', linkUrl: 'https://panamatreasures.com/catalog', ...over });

test('parseAnnouncement: subject, a body, a panamatreasures.com link and a batch id are required', () => {
  assert.equal(parseAnnouncement(ann({ subject: 'x' })).err.fields.subject, 'invalid');
  assert.equal(parseAnnouncement(ann({ bodyEs: '', bodyEn: '' })).err.fields.bodyEs, 'required');
  assert.equal(parseAnnouncement(ann({ linkUrl: 'https://evil.example/x' })).err.fields.linkUrl, 'invalid');
  assert.equal(parseAnnouncement(ann({ linkUrl: 'https://panamatreasures.com.evil.example/' })).err.fields.linkUrl, 'invalid');
  assert.equal(parseAnnouncement(ann({ batch: 'x' })).err.fields.batch, 'invalid');
  assert.equal(parseAnnouncement(ann({ linkUrl: '' })).linkUrl, '');
  assert.equal(parseAnnouncement(ann()).confirm, false);
});

test('announcement: the preview lists only who may be e-mailed; the send reaches each once, in chunks, and never an opted-out client', async () => {
  const db = fixture();
  const people = [];
  for (let i = 1; i <= MAX_PER_SEND + 3; i++) people.push(await newClient(db, { name: `Cliente ${String(i).padStart(2, '0')}`, email: `c${i}@example.test`, whatsapp: '' }));
  await newClient(db, { name: 'Sin Correo', email: '', emailConsent: false, whatsapp: '' });
  await newClient(db, { name: 'Sin Consentimiento', email: 'sc@example.test', emailConsent: false, whatsapp: '' });
  const optedOut = people[0];
  db.raw.prepare('UPDATE vip_clients SET email_optout_at = 1 WHERE id = ?').run(optedOut.id);

  const pre = await (await post(db, '/admin/api/vip/announcements', ann(), KEYS)).json();
  assert.equal(pre.total, people.length - 1);
  assert.deepEqual(pre.blocked, { noEmail: 1, noConsent: 1, optedOut: 1 });
  assert.equal(pre.recipients.some((r) => r.name === optedOut.name), false);
  assert.ok(pre.recipients.every((r) => /^c•••@example\.test$/.test(r.to)));
  assert.equal(pre.recipients.some((r) => r.to.includes('c1@')), false);

  await withFetch(ok, async (calls) => {
    const first = await (await post(db, '/admin/api/vip/announcements', ann({ confirm: true }), KEYS)).json();
    assert.deepEqual([first.sent, first.failed, first.remaining], [MAX_PER_SEND, 0, pre.total - MAX_PER_SEND]);
    const second = await (await post(db, '/admin/api/vip/announcements', ann({ confirm: true }), KEYS)).json();
    assert.deepEqual([second.sent, second.remaining], [pre.total - MAX_PER_SEND, 0]);
    const to = calls.map((c) => c.body.to[0]);
    assert.equal(new Set(to).size, to.length);        // nobody twice
    assert.equal(to.includes('c1@example.test'), false); // the opted-out client
    assert.equal(to.includes('sc@example.test'), false);
    assert.equal(calls.length, pre.total);
    const third = await (await post(db, '/admin/api/vip/announcements', ann({ confirm: true }), KEYS)).json();
    assert.deepEqual([third.sent, third.remaining], [0, 0]); // same batch: nothing left
    assert.equal(calls.length, pre.total);
  });
  // a different batch is a different announcement
  const next = await (await post(db, '/admin/api/vip/announcements', ann({ batch: 'batch-0002-bbbb' }), KEYS)).json();
  assert.equal(next.total, pre.total);
});

test('announcement: a failed send stays pending and can be retried; without keys it will not send; sales cannot reach it', async () => {
  const db = fixture();
  const a = await newClient(db, { name: 'Uno Uno', email: 'u1@example.test', whatsapp: '' });
  await newClient(db, { name: 'Dos Dos', email: 'u2@example.test', whatsapp: '' });
  await withFetch(() => ({ ok: false }), async () => {
    const r = await (await post(db, '/admin/api/vip/announcements', ann({ confirm: true }), KEYS)).json();
    assert.deepEqual([r.sent, r.failed, r.remaining], [0, 2, 2]);
  });
  await withFetch(ok, async (calls) => {
    const r = await (await post(db, '/admin/api/vip/announcements', ann({ confirm: true }), KEYS)).json();
    assert.deepEqual([r.sent, r.failed, r.remaining], [2, 0, 0]);
    assert.equal(calls.length, 2);
  });
  const noKeys = await post(db, '/admin/api/vip/announcements', ann({ batch: 'batch-0003-cccc', confirm: true }), {});
  assert.equal(noKeys.status, 409);
  assert.equal((await noKeys.json()).error, 'mail_not_configured');
  const previewNoKeys = await (await post(db, '/admin/api/vip/announcements', ann({ batch: 'batch-0003-cccc' }), {})).json();
  assert.equal(previewNoKeys.configured, false);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/vip/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ann()) }, KEYS)).status, 403);
  assert.ok(a.id);
});

test('opt-out: the token switches e-mail off for that client only; a client who opts out is not e-mailed again until a new consent is recorded', async () => {
  const db = fixture();
  const a = await newClient(db, { name: 'Ana Pérez', email: 'ana@example.test', whatsapp: '' });
  const b = await newClient(db, { name: 'Beto Ruiz', email: 'beto@example.test', whatsapp: '' });
  const tok = row(db, a.id).email_token;
  const r = await handleUnsubscribe({ token: tok, db, now: 5000 });
  assert.deepEqual(r, { status: 200, body: { ok: true } });
  assert.equal(row(db, a.id).email_optout_at, 5000);
  assert.equal(row(db, b.id).email_optout_at, null);
  // a second press changes nothing and adds no second history line
  await handleUnsubscribe({ token: tok, db, now: 9000 });
  assert.equal(row(db, a.id).email_optout_at, 5000);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_client_events WHERE client_id = ? AND field = 'email_optout'`).get(a.id).n, 1);
  // the admin sees it and stops sending
  const list = await (await call(db, 'boss@x.com', '/admin/api/vip')).json();
  assert.equal(list.clients.find((c) => c.id === a.id).emailable, false);
  assert.equal(list.clients.find((c) => c.id === a.id).emailOptOutAt, 5000);
  await withFetch(ok, async (calls) => {
    const out = await (await post(db, '/admin/api/vip/invites', { clientId: a.id, sendEmail: true }, KEYS)).json();
    assert.equal(out.email, 'not_allowed'); assert.equal(calls.length, 0);
  });
  // saving the form with the box unticked keeps the opt-out; ticking it records a new consent
  assert.equal((await (await patch(db, `/admin/api/vip/clients/${a.id}`, { name: 'Ana Pérez', emailConsent: false })).json()).client.emailOptOutAt, 5000);
  const back = (await (await patch(db, `/admin/api/vip/clients/${a.id}`, { emailConsent: true })).json()).client;
  assert.equal(back.emailable, true);
  assert.equal(back.emailOptOutAt, null);
});

test('opt-out is quiet and safe: a bad token is a 400, an unknown one looks the same as a real one, no database is a 503', async () => {
  const db = fixture();
  for (const bad of [undefined, null, '', 'short', 'A'.repeat(24), 'x'.repeat(25), 123]) assert.equal((await handleUnsubscribe({ token: bad, db, now: 1 })).status, 400, String(bad));
  assert.deepEqual(await handleUnsubscribe({ token: newToken(), db, now: 1 }), { status: 200, body: { ok: true } });
  assert.equal((await handleUnsubscribe({ token: newToken(), db: undefined, now: 1 })).status, 503);
  const boom = { prepare: () => { throw new Error('d1 down'); } };
  assert.equal((await handleUnsubscribe({ token: newToken(), db: boom, now: 1 })).status, 503);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_client_events WHERE field = 'email_optout'`).get().n, 0);
});

test('deleting a client on request removes the address and the token with the row', async () => {
  const db = fixture();
  const c = await newClient(db);
  assert.equal((await call(db, 'boss@x.com', `/admin/api/vip/clients/${c.id}`, { method: 'DELETE' })).status, 200);
  assert.equal(row(db, c.id), undefined);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_clients WHERE email != ''`).get().n, 0);
});
