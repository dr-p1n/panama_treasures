// Gate for the public side of VIP e-mail: the opt-out handler against a real SQLite with every migration applied (the schema D1 has), and the
// guarantees around it. No Next, no network.
//   A  a valid token switches e-mail off for that one client, once;  B  a bad or unknown token is quiet and never a 5xx for the wrong reason;
//   C  nothing identifying reaches the history;  D  migration 0017 is additive and keeps the old clients working.
//
//   node --test scripts/test-vip-email.mjs        # npm run test:vip-email
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import { TOKEN_RE, handleUnsubscribe } from '../src/lib/vip-email-logic.ts';

function newDb(upTo) {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) {
    if (upTo && f > upTo) break;
    raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  }
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: (sql) => stmt(sql), raw };
}
const TOKEN_A = 'abcdefghijkmnpqrstuvwxy2';
const TOKEN_B = 'zyxwvutsrqpnmkjihgfedcb3';
const seed = (db) => {
  const ins = db.raw.prepare(`INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, created_by, created_at, updated_by, updated_at, email, email_consent_on, email_consent_version, email_token) VALUES (?, '', 'watch', '', '', 'x', 1, 'x', 1, ?, '2026-11-20', 'v1', ?)`);
  ins.run('Ana Pérez', 'ana@example.test', TOKEN_A);
  ins.run('Beto Ruiz', 'beto@example.test', TOKEN_B);
};
const client = (db, name) => ({ ...db.raw.prepare('SELECT * FROM vip_clients WHERE name = ?').get(name) });

test('A: a valid token opts that client out, once, and nobody else', async () => {
  const db = newDb(); seed(db);
  assert.match(TOKEN_A, TOKEN_RE);
  assert.deepEqual(await handleUnsubscribe({ token: TOKEN_A, db, now: 1000 }), { status: 200, body: { ok: true } });
  assert.equal(client(db, 'Ana Pérez').email_optout_at, 1000);
  assert.equal(client(db, 'Beto Ruiz').email_optout_at, null);
  await handleUnsubscribe({ token: TOKEN_A, db, now: 2000 });
  assert.equal(client(db, 'Ana Pérez').email_optout_at, 1000);
  const ev = db.raw.prepare(`SELECT client_id, field, actor, at FROM vip_client_events`).all().map((e) => ({ ...e }));
  assert.deepEqual(ev, [{ client_id: client(db, 'Ana Pérez').id, field: 'email_optout', actor: 'client', at: 1000 }]);
});

test('B: bad tokens are a 400, an unknown token looks like success, a client with no token cannot be matched by an empty one', async () => {
  const db = newDb(); seed(db);
  db.raw.prepare(`INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, created_by, created_at, updated_by, updated_at) VALUES ('Sin Correo', '', '', '', '', 'x', 1, 'x', 1)`).run();
  for (const bad of ['', 'abc', TOKEN_A.toUpperCase(), `${TOKEN_A}x`, ' '.repeat(24), null, undefined, 7, { t: TOKEN_A }]) {
    assert.equal((await handleUnsubscribe({ token: bad, db, now: 1 })).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(await handleUnsubscribe({ token: 'q'.repeat(24), db, now: 1 }), { status: 200, body: { ok: true } });
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM vip_clients WHERE email_optout_at IS NOT NULL').get().n, 0);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM vip_client_events').get().n, 0);
  assert.equal((await handleUnsubscribe({ token: TOKEN_A, db: undefined, now: 1 })).status, 503);
});

test('C: the history never holds an address or a name', async () => {
  const db = newDb(); seed(db);
  await handleUnsubscribe({ token: TOKEN_A, db, now: 5 });
  const dump = JSON.stringify(db.raw.prepare('SELECT * FROM vip_client_events').all());
  for (const secret of ['ana@example.test', 'Ana', TOKEN_A]) assert.equal(dump.includes(secret), false, secret);
});

test('D: migration 0017 is additive: clients created before it keep working with no e-mail, no consent and no token', () => {
  const db = newDb('0016_consulta_shares.sql');
  db.raw.prepare(`INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, created_by, created_at, updated_by, updated_at) VALUES ('Viejo', '50760000000', 'watch', '', '', 'x', 1, 'x', 1)`).run();
  db.raw.exec(readFileSync(join(REPO, 'migrations', '0017_vip_email.sql'), 'utf8'));
  const c = client(db, 'Viejo');
  assert.deepEqual([c.email, c.email_consent_on, c.email_consent_version, c.email_optout_at, c.email_token], ['', null, '', null, '']);
  // two clients without a token do not collide on the unique index; two with the same token do
  db.raw.prepare(`INSERT INTO vip_clients (name, whatsapp, interests, notes, consent_note, created_by, created_at, updated_by, updated_at) VALUES ('Otro', '', '', '', '', 'x', 1, 'x', 1)`).run();
  db.raw.prepare(`UPDATE vip_clients SET email_token = ? WHERE name = 'Viejo'`).run(TOKEN_A);
  assert.throws(() => db.raw.prepare(`UPDATE vip_clients SET email_token = ? WHERE name = 'Otro'`).run(TOKEN_A));
});
