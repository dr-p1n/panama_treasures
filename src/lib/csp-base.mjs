// The Content-Security-Policy of the site, minus script-src. Shared by scripts/inject-csp.mjs (prerendered pages: hashes) and src/middleware.ts
// (pages rendered per request: a nonce).
export const CSP_BASE = [
  `default-src 'self'`,
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
  `font-src 'self' https://fonts.gstatic.com`,
  `img-src 'self' data: https:`,
  `connect-src 'self'`,
  `frame-src https://www.google.com https://maps.google.com`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
  `upgrade-insecure-requests`,
];
