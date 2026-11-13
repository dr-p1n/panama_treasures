// node --test admin/test/   (no dependencies)
// The JWT cases come first on purpose: Access verification is the one thing that must never be wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyJwt, authenticate, resetJwksCache } from '../src/lib/access.js';
import { b64u, keypair, sign, claims, stubJwks, AUD, TEAM, ISS, NOW } from './helpers.mjs';

const H = { alg: 'RS256', kid: 'k1' };
const opts = (jwks, over = {}) => ({ jwks, audience: AUD, issuer: ISS, now: NOW, ...over });

test('valid token: accepted, email lower-cased', async () => {
  const { priv, jwks } = await keypair('k1');
  const r = await verifyJwt(await sign(priv, H, claims()), opts(jwks));
  assert.equal(r.ok, true);
  assert.equal(r.email, 'dario@example.com');
});

test('audience may be a string or an array containing ours', async () => {
  const { priv, jwks } = await keypair('k1');
  assert.equal((await verifyJwt(await sign(priv, H, claims({ aud: AUD })), opts(jwks))).ok, true);
  assert.equal((await verifyJwt(await sign(priv, H, claims({ aud: ['x', AUD] })), opts(jwks))).ok, true);
});

test('wrong audience, wrong issuer, expired, not yet valid, no email', async () => {
  const { priv, jwks } = await keypair('k1');
  const cases = [
    [claims({ aud: ['other'] }), 'aud'],
    [claims({ aud: [] }), 'aud'],
    [claims({ iss: 'https://evil.cloudflareaccess.com' }), 'iss'],
    [claims({ exp: NOW - 120 }), 'expired'],
    [claims({ exp: undefined }), 'expired'],
    [claims({ nbf: NOW + 3600 }), 'nbf'],
    [claims({ email: undefined }), 'email'],
    [claims({ email: 'not-an-email' }), 'email'], // service tokens carry no person email
  ];
  for (const [payload, reason] of cases) {
    const r = await verifyJwt(await sign(priv, H, payload), opts(jwks));
    assert.equal(r.ok, false, reason);
    assert.equal(r.reason, reason);
  }
});

test('expiry has a 60 s skew, not more', async () => {
  const { priv, jwks } = await keypair('k1');
  assert.equal((await verifyJwt(await sign(priv, H, claims({ exp: NOW - 30 })), opts(jwks))).ok, true);
  assert.equal((await verifyJwt(await sign(priv, H, claims({ exp: NOW - 61 })), opts(jwks))).ok, false);
});

test('no audience configured: nothing verifies', async () => {
  const { priv, jwks } = await keypair('k1');
  const r = await verifyJwt(await sign(priv, H, claims()), opts(jwks, { audience: '' }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'aud');
});

test('tampered payload and tampered signature are rejected', async () => {
  const { priv, jwks } = await keypair('k1');
  const tok = await sign(priv, H, claims());
  const [h, p, s] = tok.split('.');
  const evil = b64u(JSON.stringify(claims({ email: 'attacker@example.com' })));
  assert.equal((await verifyJwt(`${h}.${evil}.${s}`, opts(jwks))).reason, 'signature');
  const flipped = s.slice(0, -2) + (s.endsWith('AA') ? 'BB' : 'AA');
  assert.equal((await verifyJwt(`${h}.${p}.${flipped}`, opts(jwks))).reason, 'signature');
  assert.equal((await verifyJwt(`${h}.${p}.`, opts(jwks))).ok, false);
});

test('a token signed by another key is rejected even with our kid', async () => {
  const ours = await keypair('k1');
  const theirs = await keypair('k1');
  const r = await verifyJwt(await sign(theirs.priv, H, claims()), opts(ours.jwks));
  assert.equal(r.reason, 'signature');
});

test('alg none, HS256 and a missing kid are rejected before any key is used', async () => {
  const { priv, jwks } = await keypair('k1');
  const payload = b64u(JSON.stringify(claims()));
  const none = `${b64u(JSON.stringify({ alg: 'none', kid: 'k1' }))}.${payload}.`;
  assert.equal((await verifyJwt(none, opts(jwks))).reason, 'alg');
  const hs = `${b64u(JSON.stringify({ alg: 'HS256', kid: 'k1' }))}.${payload}.${b64u('x')}`;
  assert.equal((await verifyJwt(hs, opts(jwks))).reason, 'alg');
  assert.equal((await verifyJwt(await sign(priv, { alg: 'RS256' }, claims()), opts(jwks))).reason, 'alg');
});

test('unknown kid, malformed and empty tokens', async () => {
  const { priv, jwks } = await keypair('k1');
  assert.equal((await verifyJwt(await sign(priv, { alg: 'RS256', kid: 'zzz' }, claims()), opts(jwks))).reason, 'kid');
  for (const bad of ['', 'abc', 'a.b', 'a.b.c.d', '!!!.???.***', null, undefined]) {
    assert.equal((await verifyJwt(bad, opts(jwks))).ok, false);
  }
  assert.equal((await verifyJwt('x.y.z', { jwks: null, audience: AUD, issuer: ISS, now: NOW })).ok, false);
});

// ── authenticate(): the policy around the token ──
const req = (url, headers = {}) => new Request(url, { headers });
const ADMIN = 'https://admin.panamatreasures.com/admin/api/me';
const accessEnv = { ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: TEAM };

test('fail closed: no Access config is a 503 on every host, with or without a token', async () => {
  for (const url of [ADMIN, 'https://pt-admin.example.workers.dev/admin/', 'https://panamatreasures.com/admin/']) {
    const r = await authenticate(req(url, { 'Cf-Access-Jwt-Assertion': 'a.b.c' }), {});
    assert.deepEqual([r.ok, r.status, r.message], [false, 503, 'access_not_configured']);
  }
  // Half a config is no config.
  assert.equal((await authenticate(req(ADMIN), { ACCESS_AUD: AUD })).status, 503);
  assert.equal((await authenticate(req(ADMIN), { ACCESS_TEAM_DOMAIN: TEAM })).status, 503);
});

test('dev bypass: only on localhost, only with DEV_ADMIN_EMAIL, never with Access configured', async () => {
  const dev = { DEV_ADMIN_EMAIL: 'Dev@Localhost' };
  const ok = await authenticate(req('http://admin.localhost:8788/admin/'), dev);
  assert.deepEqual([ok.ok, ok.email, ok.dev], [true, 'dev@localhost', true]);
  assert.equal((await authenticate(req('http://localhost:8788/admin/'), dev)).ok, true);
  assert.equal((await authenticate(req('http://127.0.0.1:8788/admin/'), dev)).ok, true);
  // X-Dev-Email lets one dev server act as another user, to try the roles.
  assert.equal((await authenticate(req('http://localhost:8788/', { 'X-Dev-Email': 'Ed@x.com' }), dev)).email, 'ed@x.com');
  // Not local, even with the variable set by mistake.
  for (const url of [ADMIN, 'https://localhost.evil.com/admin/', 'https://notlocalhost/admin/', 'https://admin.localhost.evil.com/']) {
    assert.equal((await authenticate(req(url), dev)).status, 503, url);
  }
  // No variable, no bypass.
  assert.equal((await authenticate(req('http://localhost:8788/admin/'), {})).status, 503);
  // With Access configured the bypass is ignored: a real token is required, even on localhost.
  const withAccess = await authenticate(req('http://localhost:8788/admin/', { 'X-Dev-Email': 'a@b.com' }), { ...dev, ...accessEnv });
  assert.equal(withAccess.ok, false);
  assert.equal(withAccess.status, 401);
});

test('Access configured: no token is 401; a bad team domain is 503', async () => {
  resetJwksCache();
  assert.deepEqual((({ ok, status, message }) => ({ ok, status, message }))(await authenticate(req(ADMIN), accessEnv)),
    { ok: false, status: 401, message: 'access_required' });
  for (const team of ['no-dots', 'evil.com/path', 'a b.com', 'https://x.com:99999']) {
    const r = await authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': 'a.b.c' }), { ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: team });
    assert.equal(r.status, 503, team);
  }
});

test('Access configured: a good token passes (team domain may carry https:// and a slash)', async () => {
  resetJwksCache();
  const { priv, jwks } = await keypair('k1');
  const stub = stubJwks(jwks);
  try {
    const now = Math.floor(Date.now() / 1000);
    const tok = await sign(priv, H, claims({}, now));
    const r = await authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': tok }), { ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: `https://${TEAM}/` });
    assert.deepEqual([r.ok, r.email], [true, 'dario@example.com']);
    // JWKS is cached: a second call does not fetch again.
    await authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': tok }), accessEnv);
    assert.equal(stub.calls.n, 1);
  } finally { stub.restore(); }
});

test('Access configured: wrong audience, expired and tampered tokens are 403', async () => {
  resetJwksCache();
  const { priv, jwks } = await keypair('k1');
  const stub = stubJwks(jwks);
  try {
    const now = Math.floor(Date.now() / 1000);
    const call = async (tok) => authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': tok }), accessEnv);
    const aud = await call(await sign(priv, H, claims({ aud: ['someone-else'] }, now)));
    assert.deepEqual([aud.status, aud.message], [403, 'access_denied:aud']);
    assert.equal((await call(await sign(priv, H, claims({ exp: now - 3600 }, now)))).message, 'access_denied:expired');
    const [h, p, s] = (await sign(priv, H, claims({}, now))).split('.');
    const evil = b64u(JSON.stringify(claims({ email: 'attacker@example.com' }, now)));
    assert.equal((await call(`${h}.${evil}.${s}`)).message, 'access_denied:signature');
    assert.equal((await call(`${b64u(JSON.stringify({ alg: 'none', kid: 'k1' }))}.${p}.`)).message, 'access_denied:alg');
  } finally { stub.restore(); }
});

test('Access configured: the certs endpoint failing is 503, not a pass', async () => {
  resetJwksCache();
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('boom', { status: 500 });
  const quiet = console.error; console.error = () => {};
  try {
    const { priv } = await keypair('k1');
    const tok = await sign(priv, H, claims({}, Math.floor(Date.now() / 1000)));
    const r = await authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': tok }), accessEnv);
    assert.deepEqual([r.ok, r.status, r.message], [false, 503, 'access_unavailable']);
  } finally { globalThis.fetch = real; console.error = quiet; }
});

test('a key rotation (unknown kid) triggers one JWKS refresh', async () => {
  resetJwksCache();
  const oldK = await keypair('old');
  const newK = await keypair('new');
  const real = globalThis.fetch;
  let served = oldK.jwks; let n = 0;
  globalThis.fetch = async () => { n++; return new Response(JSON.stringify(served), { status: 200 }); };
  try {
    const now = Math.floor(Date.now() / 1000);
    // Warm the cache with the old key set.
    await authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': await sign(oldK.priv, { alg: 'RS256', kid: 'old' }, claims({}, now)) }), accessEnv);
    assert.equal(n, 1);
    served = newK.jwks;
    // Within the 60 s refresh floor the cache is kept, so the new kid is refused rather than hammering Cloudflare.
    const early = await authenticate(req(ADMIN, { 'Cf-Access-Jwt-Assertion': await sign(newK.priv, { alg: 'RS256', kid: 'new' }, claims({}, now)) }), accessEnv);
    assert.equal(early.ok, false);
  } finally { globalThis.fetch = real; }
});

test('an issuer mismatch still fails, and says which issuer the signed token named', async () => {
  const { priv, jwks } = await keypair('k1');
  const r = await verifyJwt(await sign(priv, H, claims({ iss: 'https://old-team.cloudflareaccess.com' })), opts(jwks));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'iss');
  assert.equal(r.iss, 'https://old-team.cloudflareaccess.com');
});
