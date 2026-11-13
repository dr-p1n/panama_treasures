// Cloudflare Access: verify the Cf-Access-Jwt-Assertion header inside the Worker.
// The route being behind Access is never trusted on its own, and the Worker fails closed: if Access is
// not configured the admin is unavailable everywhere, except local dev with an explicit opt-in.
// Pattern taken from the Verite admin (verite-sip-platform/src/lib/access.js); written for this project.
const dec = new TextDecoder();
const enc = new TextEncoder();

function b64uBytes(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const b64uJson = (s) => JSON.parse(dec.decode(b64uBytes(s)));
const fail = (reason) => ({ ok: false, reason });

/**
 * Pure verification of an Access JWT against a JWKS. Exported for tests.
 * Requires RS256, a known kid, a valid signature, the app's audience tag, the team issuer, a live
 * exp/nbf and a person's email (service tokens carry none and are not admins).
 */
export async function verifyJwt(token, { jwks, audience, issuer, now = Math.floor(Date.now() / 1000), skew = 60 }) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return fail('malformed');
  let header;
  let payload;
  try {
    header = b64uJson(parts[0]);
    payload = b64uJson(parts[1]);
  } catch {
    return fail('malformed');
  }
  if (!header || !payload || header.alg !== 'RS256' || !header.kid) return fail('alg');
  const jwk = ((jwks && jwks.keys) || []).find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) return fail('kid');

  let ok = false;
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uBytes(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  } catch {
    return fail('signature');
  }
  if (!ok) return fail('signature');

  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience || !aud.includes(audience)) return fail('aud');
  // A validly signed token from the wrong issuer (a renamed team): say which one, for the operator's log.
  if (payload.iss !== issuer) return { ok: false, reason: 'iss', iss: typeof payload.iss === 'string' ? payload.iss.slice(0, 120) : null };
  if (typeof payload.exp !== 'number' || payload.exp + skew < now) return fail('expired');
  if (typeof payload.nbf === 'number' && payload.nbf - skew > now) return fail('nbf');
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) return fail('email');
  return { ok: true, email: payload.email.toLowerCase(), payload };
}

// ── JWKS: cached per isolate; one forced refresh (at most once a minute) when the kid is unknown ──
let cache = { team: null, jwks: null, at: 0 };
const TTL = 10 * 60 * 1000;
const MIN_REFRESH = 60 * 1000;

/** For tests: forget the cached key set. */
export const resetJwksCache = () => { cache = { team: null, jwks: null, at: 0 }; };

async function loadJwks(team, force = false) {
  const age = Date.now() - cache.at;
  const same = cache.team === team && cache.jwks;
  if (same && !force && age < TTL) return cache.jwks;
  if (same && force && age < MIN_REFRESH) return cache.jwks;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const jwks = await res.json();
  cache = { team, jwks, at: Date.now() };
  return jwks;
}

const normTeam = (v) => String(v || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
const TEAM_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

export const isLocalHost = (host) => host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');

/**
 * Who is calling the admin? Returns { ok:true, email } or { ok:false, status, message }.
 * - ACCESS_AUD + ACCESS_TEAM_DOMAIN set: the JWT must verify (also in local dev).
 * - Not set: only local dev with DEV_ADMIN_EMAIL (.dev.vars) gets through. Production and workers.dev
 *   answer 503, so a missing secret can never open the admin.
 * `message` is a diagnostic code for operators (English); the page shows the shop owner Spanish text.
 */
export async function authenticate(request, env) {
  const team = normTeam(env.ACCESS_TEAM_DOMAIN);
  const aud = String(env.ACCESS_AUD || '').trim();

  if (aud && team) {
    if (!TEAM_RE.test(team)) return { ok: false, status: 503, message: 'access_misconfigured' };
    const token = request.headers.get('Cf-Access-Jwt-Assertion');
    if (!token) return { ok: false, status: 401, message: 'access_required' };
    try {
      let jwks = await loadJwks(team);
      let res = await verifyJwt(token, { jwks, audience: aud, issuer: `https://${team}` });
      if (!res.ok && res.reason === 'kid') {
        jwks = await loadJwks(team, true);
        res = await verifyJwt(token, { jwks, audience: aud, issuer: `https://${team}` });
      }
      if (!res.ok) {
        if (res.reason === 'iss') console.error(JSON.stringify({ msg: 'access.iss_mismatch', got: res.iss, expected: `https://${team}` }));
        return { ok: false, status: 403, message: `access_denied:${res.reason}` };
      }
      return { ok: true, email: res.email };
    } catch (err) {
      console.error(JSON.stringify({ msg: 'access.jwks_failed', err: String(err?.message || err) }));
      return { ok: false, status: 503, message: 'access_unavailable' };
    }
  }

  const host = new URL(request.url).hostname.toLowerCase();
  if (isLocalHost(host) && env.DEV_ADMIN_EMAIL) {
    // Local only: X-Dev-Email lets one dev server act as different users to try the roles.
    const as = request.headers.get('X-Dev-Email');
    return { ok: true, email: String(as || env.DEV_ADMIN_EMAIL).toLowerCase(), dev: true, devOwner: !as };
  }
  return { ok: false, status: 503, message: 'access_not_configured' };
}
