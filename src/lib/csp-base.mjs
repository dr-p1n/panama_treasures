// The Content-Security-Policy of the site, minus script-src. Shared by scripts/inject-csp.mjs (prerendered pages: hashes) and src/middleware.ts
// (pages rendered per request: a nonce).
// Yappy's button (src/components/YappyPay.tsx). On every route: moving between pages keeps the first page's policy. Its documentation does not list
// the addresses the button calls, so connect/frame allow Yappy's own domains; check the browser console in Preview.
export const YAPPY_SCRIPTS = 'https://bt-cdn.yappy.cloud https://bt-cdn-uat.yappycloud.com';
const YAPPY_HOSTS = 'https://*.yappy.cloud https://*.yappycloud.com https://*.bgeneral.cloud';

export const CSP_BASE = [
  `default-src 'self'`,
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
  `font-src 'self' https://fonts.gstatic.com`,
  `img-src 'self' data: https:`,
  `connect-src 'self' ${YAPPY_HOSTS}`,
  `frame-src https://www.google.com https://maps.google.com ${YAPPY_HOSTS}`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
  `upgrade-insecure-requests`,
];
