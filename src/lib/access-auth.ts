import { createRemoteJWKSet, jwtVerify } from 'jose';

// Verifies the Cf-Access-Jwt-Assertion header Cloudflare Access injects on
// every request once an Access application is configured in front of this
// route. Without CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD set (e.g. local dev,
// or before Julio finishes the dashboard setup in docs/hosted-admin-setup.md),
// verification is skipped entirely — see verifyAccessRequest for the
// fail-closed-in-production / open-in-dev behavior.

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksTeamDomain: string | null = null;

function getJwks(teamDomain: string) {
  if (!jwks || jwksTeamDomain !== teamDomain) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksTeamDomain = teamDomain;
  }
  return jwks;
}

export interface AccessResult {
  ok: boolean;
  email?: string;
}

// Cloudflare Access is configured (production, once Julio finishes dashboard
// setup) when both env vars are present. Local dev without them is left open
// so `npm run dev` keeps working without Access — mirrors scripts/admin-server.mjs,
// which is explicitly LAN/local-trust-only today.
export function isAccessConfigured(): boolean {
  return Boolean(process.env.CF_ACCESS_TEAM_DOMAIN && process.env.CF_ACCESS_AUD);
}

export async function verifyAccessRequest(request: Request): Promise<AccessResult> {
  const teamDomain = process.env.CF_ACCESS_TEAM_DOMAIN;
  const aud = process.env.CF_ACCESS_AUD;

  if (!teamDomain || !aud) {
    // Not configured yet — fail closed in production, open in dev.
    return { ok: process.env.NODE_ENV !== 'production' };
  }

  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return { ok: false };

  try {
    const { payload } = await jwtVerify(token, getJwks(teamDomain), {
      issuer: `https://${teamDomain}`,
      audience: aud,
    });
    return { ok: true, email: typeof payload.email === 'string' ? payload.email : undefined };
  } catch {
    return { ok: false };
  }
}
