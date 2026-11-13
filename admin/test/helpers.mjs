// Test helpers shared by the admin tests (no dependencies; node:test + node:sqlite).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export const b64u = (buf) => Buffer.from(buf).toString('base64url');
export const AUD = 'aud-tag-123';
export const TEAM = 'panamatreasures.cloudflareaccess.com';
export const ISS = `https://${TEAM}`;
export const NOW = 1_800_000_000;

export async function keypair(kid) {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return { priv: kp.privateKey, jwks: { keys: [{ kty: 'RSA', kid, n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig' }] } };
}

export async function sign(priv, header, payload) {
  const h = b64u(JSON.stringify(header));
  const p = b64u(JSON.stringify(payload));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}

/** A payload Access would issue; override fields per test. `now` defaults to the real clock for end-to-end tests. */
export const claims = (over = {}, now = NOW) => ({
  aud: [AUD], iss: ISS, email: 'Dario@Example.com', exp: now + 600, nbf: now - 10, ...over,
});

/** Replace global fetch with a JWKS endpoint for `team`; returns a restore function and a call counter. */
export function stubJwks(jwks, team = TEAM) {
  const real = globalThis.fetch;
  const calls = { n: 0 };
  globalThis.fetch = async (url) => {
    if (String(url) === `https://${team}/cdn-cgi/access/certs`) {
      calls.n++;
      return new Response(JSON.stringify(jwks), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('not stubbed', { status: 500 });
  };
  return { restore: () => { globalThis.fetch = real; }, calls };
}

/** A D1-shaped wrapper over node:sqlite with every migration in ../../migrations applied. */
export function memoryDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const dir = new URL('../../migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => {
      const r = db.prepare(sql).run(...args);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
  });
  return { prepare: (sql) => stmt(sql), raw: db };
}
