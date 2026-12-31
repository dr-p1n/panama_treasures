#!/usr/bin/env node
// Post-build: replace _headers in the deploy artifact with one that has
// per-route Content-Security-Policy entries pinned to sha256 hashes of the
// inline <script> blocks actually present in each prerendered HTML file.
// Run after `npx @cloudflare/next-on-pages`.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const STATIC_DIR = join(ROOT, '.vercel/output/static');
const TEMPLATE = join(ROOT, 'public/_headers');
const OUT = join(STATIC_DIR, '_headers');

// Yappy's button (src/components/YappyPay.tsx). On every route: moving between pages keeps the first page's policy. Its documentation does not list
// the addresses the button calls, so connect/frame allow Yappy's own domains; check the browser console in Preview.
const YAPPY_SCRIPTS = 'https://bt-cdn.yappy.cloud https://bt-cdn-uat.yappycloud.com';
const YAPPY_HOSTS = 'https://*.yappy.cloud https://*.yappycloud.com https://*.bgeneral.cloud';

const CSP_BASE = [
  `default-src 'self'`,
  // script-src is filled in per-route with hashes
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

function walkHtml(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) {
      if (name === '_next' || name === 'cdn-cgi' || name === 'assets' || name === 'images') continue;
      walkHtml(p, acc);
    } else if (s.isFile() && p.endsWith('.html')) {
      acc.push(p);
    }
  }
  return acc;
}

function extractInlineScripts(html) {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const out = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue; // external
    const body = m[2];
    if (body.length === 0) continue;
    out.push(body);
  }
  return out;
}

function sha256b64(s) {
  return createHash('sha256').update(s, 'utf8').digest('base64');
}

function htmlPathToRoute(htmlAbsPath) {
  const rel = relative(STATIC_DIR, htmlAbsPath).replace(/\\/g, '/');
  // index.html → /
  // foo.html → /foo
  // foo/index.html → /foo
  // foo/bar.html → /foo/bar
  const noExt = rel.replace(/\.html$/, '');
  if (noExt === 'index') return '/';
  if (noExt.endsWith('/index')) return '/' + noExt.slice(0, -'/index'.length);
  return '/' + noExt;
}

function buildCsp(hashes) {
  const scriptSrc = [`'self'`, YAPPY_SCRIPTS, ...hashes.map((h) => `'sha256-${h}'`)].join(' ');
  return [`script-src ${scriptSrc}`, ...CSP_BASE].join('; ');
}

function loadTemplate() {
  // Accept the existing _headers file as a template; strip any
  // existing Content-Security-Policy lines (we generate them).
  const raw = readFileSync(TEMPLATE, 'utf8');
  const cleaned = raw
    .split('\n')
    .filter((line) => !/^\s*Content-Security-Policy\s*:/i.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
  return cleaned + '\n';
}

function main() {
  const htmls = walkHtml(STATIC_DIR);
  if (htmls.length === 0) {
    console.error(`[inject-csp] No HTML files found under ${STATIC_DIR}`);
    process.exit(1);
  }

  const template = loadTemplate();
  const lines = [template.trimEnd(), ''];

  // Sorted for deterministic output
  htmls.sort();

  const summary = [];
  for (const file of htmls) {
    const html = readFileSync(file, 'utf8');
    const scripts = extractInlineScripts(html);
    const hashes = [...new Set(scripts.map(sha256b64))];
    const route = htmlPathToRoute(file);

    const csp = buildCsp(hashes);
    lines.push(route);
    lines.push(`  Content-Security-Policy: ${csp}`);
    lines.push('');
    summary.push({ route, scripts: scripts.length, hashes: hashes.length });
  }

  writeFileSync(OUT, lines.join('\n'));

  console.log('[inject-csp] Wrote', OUT);
  for (const row of summary) {
    console.log(`  ${row.route.padEnd(28)} scripts=${row.scripts} unique=${row.hashes}`);
  }
}

main();
