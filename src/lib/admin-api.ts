// Shared gate + error shape for every /admin/api/* endpoint.
//
// src/middleware.ts already blocks unauthenticated requests to /admin/*, but
// each endpoint verifies again: the matcher is the only thing standing between
// a future route rename and an open write endpoint against the repo.
import { verifyAccessRequest } from './access-auth';
import { getCatalogRepoConfig, GitHubError, type CatalogRepoConfig } from './github-catalog';

// Same wording as src/middleware.ts, so a failure reads identically whether it
// surfaces in the browser or in a fetch response.
const ACCESS_MESSAGES: Record<string, string> = {
  'not-configured':
    'Admin access not configured: CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD are not set on this deployment.',
  'no-assertion':
    'Admin access denied: no Cloudflare Access assertion on this request. This hostname is not covered by the Access application — use the hostname the Access app protects.',
  'invalid-assertion':
    'Admin access denied: the Cloudflare Access assertion failed verification (wrong team domain or AUD tag).',
};

/** Caller-error signal: anything thrown as a BadRequest becomes an HTTP 400. */
export class BadRequest extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BadRequest';
  }
}

export function badRequest(message: string): never {
  throw new BadRequest(message);
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export interface AdminSession {
  email?: string;
  config: CatalogRepoConfig;
}

/**
 * Returns a Response to send back on failure, or the verified session on success.
 * Callers: `const gate = await requireAdmin(request); if (gate instanceof Response) return gate;`
 */
export async function requireAdmin(request: Request): Promise<AdminSession | Response> {
  const access = await verifyAccessRequest(request);
  if (!access.ok) {
    return json({ error: access.reason, message: ACCESS_MESSAGES[access.reason] }, 403);
  }

  const config = getCatalogRepoConfig();
  if (!config) {
    return json(
      {
        error: 'github-not-configured',
        message:
          'Catalog editing is not configured: GITHUB_TOKEN is not set as a Pages runtime variable on this deployment (see docs/hosted-admin-setup.md).',
      },
      503
    );
  }

  return { email: access.email, config };
}

/** Maps thrown BadRequest -> 400 and GitHubError -> its own status; anything else is a 502. */
export function errorResponse(error: unknown): Response {
  if (error instanceof BadRequest) {
    return json({ error: 'bad-request', message: error.message }, 400);
  }
  if (error instanceof GitHubError) {
    return json({ error: 'github', message: error.message, detail: error.detail }, error.status);
  }
  return json(
    { error: 'unexpected', message: error instanceof Error ? error.message : String(error) },
    502
  );
}
