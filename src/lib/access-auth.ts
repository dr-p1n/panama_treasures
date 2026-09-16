import { createRemoteJWKSet, jwtVerify } from 'jose';
import { readEnv } from './runtime-env';

// Verifies the Cf-Access-Jwt-Assertion header Cloudflare Access injects once an
// Access application sits in front of this hostname + path.
//
// Config comes from CF_ACCESS_TEAM_DOMAIN + CF_ACCESS_AUD, read via readEnv()
// (see src/lib/runtime-env.ts for why process.env alone is not enough here).

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksTeamDomain: string | null = null;

function getJwks(teamDomain: string) {
  if (!jwks || jwksTeamDomain !== teamDomain) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksTeamDomain = teamDomain;
  }
  return jwks;
}

export interface AccessConfig {
  teamDomain: string;
  aud: string;
}

export function getAccessConfig(): AccessConfig | null {
  const teamDomain = readEnv('CF_ACCESS_TEAM_DOMAIN');
  const aud = readEnv('CF_ACCESS_AUD');
  return teamDomain && aud ? { teamDomain, aud } : null;
}

export type AccessResult =
  | { ok: true; email?: string }
  | { ok: false; reason: 'not-configured' | 'no-assertion' | 'invalid-assertion' };

export async function verifyAccessRequest(request: Request): Promise<AccessResult> {
  const config = getAccessConfig();

  if (!config) {
    // Fail closed in production; stay open for local `npm run dev`, matching the
    // trust model of the LAN-only scripts/admin-server.mjs.
    return process.env.NODE_ENV === 'production'
      ? { ok: false, reason: 'not-configured' }
      : { ok: true };
  }

  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return { ok: false, reason: 'no-assertion' };

  try {
    const { payload } = await jwtVerify(token, getJwks(config.teamDomain), {
      issuer: `https://${config.teamDomain}`,
      audience: config.aud,
    });
    return { ok: true, email: typeof payload.email === 'string' ? payload.email : undefined };
  } catch {
    return { ok: false, reason: 'invalid-assertion' };
  }
}
