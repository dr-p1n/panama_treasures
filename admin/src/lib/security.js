// Security headers for every response the Worker produces. public/_headers carries the same set for
// the asset layer, and test/security.test.mjs fails if the two drift apart.
//
// The CSP is strict on purpose: no 'unsafe-inline', no inline <script>/<style>/style="" and no third
// parties. Widening it (for example img-src for the public photo host at Step 4) is a deliberate edit
// here AND in public/_headers.
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' https://media.panamatreasures.com https://panamatreasures.com", // the media bucket (an upload shown right away) and the public site (a piece's current photo, for a preview)
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const PERMISSIONS_POLICY = [
  'accelerometer=()', 'camera=()', 'display-capture=()', 'geolocation=()', 'gyroscope=()', 'hid=()',
  'magnetometer=()', 'microphone=()', 'midi=()', 'payment=()', 'publickey-credentials-get=()',
  'serial=()', 'usb=()', 'xr-spatial-tracking=()',
].join(', ');

export const HSTS = 'max-age=63072000; includeSubDomains; preload';

export const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': PERMISSIONS_POLICY,
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

/** Returns the response with the security headers set (a handler's own value is never overridden, except Cache-Control, see index.js). */
export function withSecurityHeaders(res, url) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  // HSTS only over https: never pin localhost's plain-http dev server.
  if (url.protocol === 'https:' && !out.headers.has('Strict-Transport-Security')) out.headers.set('Strict-Transport-Security', HSTS);
  return out;
}
