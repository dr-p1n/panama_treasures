import { NextResponse, type NextRequest } from 'next/server';
import { verifyAccessRequest } from '@/lib/access-auth';
import { CSP_BASE, YAPPY_SCRIPTS } from '@/lib/csp-base.mjs';

// Cloudflare Access handles the login redirect itself, upstream of this app, for
// any hostname its application covers. This middleware therefore only ever
// verifies — it never redirects to the login page. Redirecting here would loop
// forever on a hostname Access does not cover (the request would come back with
// no assertion, redirect again, and so on).
const MESSAGES: Record<string, string> = {
  'not-configured': 'Admin access not configured: CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD are not set on this deployment.',
  'no-assertion': 'Admin access denied: no Cloudflare Access assertion on this request. This hostname is not covered by the Access application — use the hostname the Access app protects.',
  'invalid-assertion': 'Admin access denied: the Cloudflare Access assertion failed verification (wrong team domain or AUD tag).',
};

// /lista is rendered per request (its link preview names the list), so public/_headers does not reach it: the same headers are set here, with a
// nonce in script-src that Next puts on its own inline scripts.
function listHeaders(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = [`script-src 'self' 'nonce-${nonce}' ${YAPPY_SCRIPTS}`, ...CSP_BASE].join('; ');
  const enforce = process.env.NODE_ENV === 'production'; // `next dev` needs eval
  const forwarded = new Headers(request.headers);
  if (enforce) forwarded.set('content-security-policy', csp); // where Next reads the nonce from
  const response = NextResponse.next({ request: { headers: forwarded } });
  const headers: Record<string, string> = {
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(enforce ? { 'Content-Security-Policy': csp } : {}),
  };
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === '/lista') return listHeaders(request);

  const result = await verifyAccessRequest(request);
  if (result.ok) return NextResponse.next();

  return new NextResponse(MESSAGES[result.reason], {
    status: 403,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

export const config = {
  matcher: ['/admin/:path*', '/lista'],
};
