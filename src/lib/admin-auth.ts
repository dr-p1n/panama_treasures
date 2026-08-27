/**
 * Cloudflare Access token verification.
 *
 * Access guards `panamatreasures.com/admin` at the network edge, but Cloudflare
 * Pages also serves this site at `panamatreasures-ecommerce.pages.dev`, and
 * Access policies bind to a hostname. There is no setting to switch that second
 * address off, so a request to `<project>.pages.dev/admin` reaches the Worker
 * without ever meeting the login. Verifying the token here closes that door:
 * such a request carries no assertion and fails closed.
 *
 * Env (Cloudflare Pages → Settings → Environment variables):
 *   CF_ACCESS_TEAM_DOMAIN   e.g. panamatreasures.cloudflareaccess.com
 *   CF_ACCESS_AUD           the Application Audience tag from the Access app
 */

const TOKEN_HEADER = 'cf-access-jwt-assertion';
const TOKEN_COOKIE = 'CF_Authorization';

type Jwk = JsonWebKey & { kid: string };

// Cached per isolate. Cloudflare rotates these keys periodically, so the cache
// is time-boxed rather than permanent.
let keyCache: { fetchedAt: number; keys: Jwk[] } | null = null;
const KEY_TTL_MS = 60 * 60 * 1000; // 1 hour

function b64urlToBytes(s: string): ArrayBuffer {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const buf = new ArrayBuffer(bin.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) view[i] = bin.charCodeAt(i);
  return buf;
}

function b64urlToJson<T>(s: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s))) as T;
}

async function getSigningKeys(teamDomain: string): Promise<Jwk[]> {
  if (keyCache && Date.now() - keyCache.fetchedAt < KEY_TTL_MS) {
    return keyCache.keys;
  }
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs fetch failed: ${res.status}`);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  keyCache = { fetchedAt: Date.now(), keys };
  return keys;
}

function readToken(headers: Headers): string | null {
  const direct = headers.get(TOKEN_HEADER);
  if (direct) return direct;
  // Browsers navigating to the page send the cookie rather than the header.
  const cookie = headers.get('cookie') || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${TOKEN_COOKIE}=([^;]+)`));
  return match ? match[1] : null;
}

/**
 * Returns the verified email address, or null. Never throws — any failure
 * (missing config, missing token, bad signature, expired) is a denial.
 */
export async function getAdminEmail(headers: Headers): Promise<string | null> {
  const teamDomain = process.env.CF_ACCESS_TEAM_DOMAIN;
  const aud = process.env.CF_ACCESS_AUD;
  // Unconfigured means unprotected, so refuse rather than wave everyone through.
  if (!teamDomain || !aud) return null;

  const token = readToken(headers);
  if (!token) return null;

  try {
    const [headerB64, payloadB64, sigB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !sigB64) return null;

    const { kid, alg } = b64urlToJson<{ kid: string; alg: string }>(headerB64);
    if (alg !== 'RS256') return null;

    const jwk = (await getSigningKeys(teamDomain)).find((k) => k.kid === kid);
    if (!jwk) return null;

    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signed = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlToBytes(sigB64),
      signed
    );
    if (!valid) return null;

    const claims = b64urlToJson<{
      aud?: string | string[];
      email?: string;
      exp?: number;
      iss?: string;
    }>(payloadB64);

    const now = Math.floor(Date.now() / 1000);
    if (!claims.exp || claims.exp < now) return null;
    if (claims.iss !== `https://${teamDomain}`) return null;

    // A token minted for a different Access application must not open this one.
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(aud)) return null;

    return claims.email ?? null;
  } catch {
    return null;
  }
}
