// Gate for the invite-only VIP menu (public side): the code format, that only a hash is ever stored or compared, that a wrong / revoked /
// expired code are one and the same refusal, that only active entries are returned, and that an appointment can remember its invite.
//   A  code format; B  hash; C  opening the menu; D  one refusal for every bad code; E  failures never leak; F  appointment keeps its invite.
//
//   node --test scripts/test-vip.mjs        # npm run test:vip
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import { CODE_LENGTH, findInvite, formatCode, handleMenu, hashCode, normalizeCode } from '../src/lib/vip-logic.ts';
import { handleAppointment } from '../src/lib/appointment-logic.ts';

const NOW = 1_800_000_000_000;
const CODE = 'K7QM2WXP9DRT';

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { prepare: (sql) => stmt(sql), raw };
}
async function invite(db, over = {}) {
  const hash = await hashCode(over.code ?? CODE);
  db.raw.prepare(`INSERT INTO vip_invites (code_hash, label, created_by, created_at, expires_at, revoked_at) VALUES (?, ?, 'a@x.com', 1, ?, ?)`).run(hash, over.label ?? 'Sr. Pérez', over.expiresAt ?? null, over.revokedAt ?? null);
}
const entry = (db, over = {}) => db.raw.prepare(`INSERT INTO vip_entries (kind, title_es, title_en, price_usd, image, active, sort, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, '', ?, ?, 1, 1, 'a@x.com')`)
  .run(over.kind ?? 'piece', over.es ?? 'Pieza', over.en ?? 'Piece', over.price ?? null, over.active ?? 1, over.sort ?? 0);

test('A: the code is 12 Crockford characters; dashes, spaces, case and look-alikes are forgiven', () => {
  assert.equal(CODE_LENGTH, 12);
  assert.equal(normalizeCode('k7qm-2wxp-9drt'), CODE);
  assert.equal(normalizeCode(' K7QM 2WXP 9DRT '), CODE);
  assert.equal(normalizeCode('K7QM2WXP9DRT'), CODE);
  assert.equal(normalizeCode('K7QM2WXP9DR'), ''); // too short
  assert.equal(normalizeCode('K7QM2WXP9DRTT'), ''); // too long
  assert.equal(normalizeCode('K7QM2WXP9DRU'), ''); // U is not in the alphabet
  assert.equal(normalizeCode('O0O0O0O0O0O0'), '000000000000'); // O reads as 0
  assert.equal(normalizeCode(null), '');
  assert.equal(formatCode(CODE), 'K7QM-2WXP-9DRT');
});

test('B: the hash is stable, salted by a fixed prefix, and not the code', async () => {
  const h = await hashCode(CODE);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, await hashCode(CODE));
  assert.notEqual(h, await hashCode('K7QM2WXP9DRS'));
  assert.ok(!h.includes(CODE));
});

test('C: a good code opens the menu: active entries only, in the shop\'s order, and the use is counted', async () => {
  const db = newDb();
  await invite(db);
  entry(db, { es: 'B', en: 'B', sort: 2 });
  entry(db, { es: 'A', en: 'A', sort: 1, price: 4500, kind: 'offer' });
  entry(db, { es: 'Oculta', en: 'Hidden', active: 0 });
  const res = await handleMenu({ code: 'k7qm-2wxp-9drt', db, now: NOW });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.entries.map((e) => e.titleEs), ['A', 'B']);
  assert.equal(res.body.entries[0].priceUsd, 4500);
  assert.equal(res.body.entries[1].priceUsd, null);
  await handleMenu({ code: CODE, db, now: NOW + 5 });
  const row = db.raw.prepare('SELECT uses, last_seen_at FROM vip_invites').get();
  assert.equal(row.uses, 2);
  assert.equal(row.last_seen_at, NOW + 5);
});

test('D: unknown, malformed, revoked and expired codes get exactly the same refusal', async () => {
  const db = newDb();
  await invite(db);
  await invite(db, { code: 'AAAABBBBCCCC', revokedAt: 5 });
  await invite(db, { code: 'DDDDEEEEFFFF', expiresAt: NOW - 1 });
  entry(db);
  const outs = [];
  for (const code of ['ZZZZZZZZZZZZ', 'nope', '', undefined, 'AAAABBBBCCCC', 'DDDDEEEEFFFF']) outs.push(JSON.stringify(await handleMenu({ code, db, now: NOW })));
  assert.equal(new Set(outs).size, 1);
  assert.deepEqual(JSON.parse(outs[0]), { status: 404, body: { ok: false, error: 'not_found' } });
  assert.equal(db.raw.prepare('SELECT SUM(uses) AS n FROM vip_invites').get().n, 0); // a refusal counts nothing
  const future = newDb();
  await invite(future, { expiresAt: NOW + 1000 });
  assert.equal((await handleMenu({ code: CODE, db: future, now: NOW })).status, 200);
  assert.equal((await handleMenu({ code: CODE, db: future, now: NOW + 1000 })).status, 404); // expiry is exclusive
});

test('E: a database failure never leaks; no database is a 503', async () => {
  const broken = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('D1 down: secret'); }, first: async () => { throw new Error('secret'); }, all: async () => { throw new Error('secret'); } }) }) };
  const res = await handleMenu({ code: CODE, db: broken, now: NOW });
  assert.equal(res.status, 503);
  assert.ok(!JSON.stringify(res.body).includes('secret'));
  assert.equal((await handleMenu({ code: CODE, db: undefined, now: NOW })).status, 503);
});

test('F: an appointment requested through an invite remembers it; findInvite resolves it', async () => {
  const db = newDb();
  await invite(db);
  const inv = await findInvite(db, CODE, NOW);
  assert.ok(inv && inv.id === 1);
  assert.equal(await findInvite(db, 'ZZZZZZZZZZZZ', NOW), null);
  const slot = (() => { const d = new Date(NOW); let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 3, 16); while ([0, 6].includes(new Date(t - 5 * 3600_000).getUTCDay())) t += 86_400_000; return t; })();
  const body = { kind: 'view', slot, name: 'Ana Pérez', whatsapp: '5076123456', consent: true, lang: 'es' };
  assert.equal((await handleAppointment({ body, db, now: NOW, inviteId: inv.id })).status, 200);
  assert.equal(db.raw.prepare('SELECT invite_id FROM appointments').get().invite_id, 1);
  const plain = { ...body, whatsapp: '5076999999' };
  assert.equal((await handleAppointment({ body: plain, db, now: NOW })).status, 200);
  assert.equal(db.raw.prepare('SELECT invite_id FROM appointments WHERE whatsapp = ?').get('5076999999').invite_id, null);
});

test('G: nothing that feeds the public site reads the VIP tables (they must never reach watches.json, catalog.json, llms.txt or the sitemap)', () => {
  const feeders = ['scripts/export-campaigns-from-d1.mjs', 'scripts/export-content-from-d1.mjs', 'scripts/record-publish.py', 'scripts/generate-ai-index.mjs', 'src/app/sitemap.ts', '.github/workflows/publish-inventory.yml'];
  for (const f of feeders) {
    let text = '';
    try { text = readFileSync(join(REPO, f), 'utf8'); } catch { continue; }
    assert.ok(!/vip_(invites|entries|events)/.test(text), `${f} must not read the VIP tables`);
  }
  assert.ok(/Disallow|disallow/.test(readFileSync(join(REPO, 'src/app/robots.ts'), 'utf8')) && readFileSync(join(REPO, 'src/app/robots.ts'), 'utf8').includes("'/vip'"));
});
