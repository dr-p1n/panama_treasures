// Guards for /consulta-digital (Quilate and Buril as indexable pages).
//   node --test scripts/test-consulta-digital.mjs        (Node 22.18 or newer)
//   npm run test:consulta
// The engines have their own tests: node --test scripts/arqueo-tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
// What a visitor or a crawler can read: comments are the team's notes, so they are left out of the copy checks.
const copy = (p) => (/\.(tsx?|js|mjs)$/.test(p) ? read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1') : read(p));
const walk = (dir) => readdirSync(join(root, dir)).flatMap((f) => {
  const rel = join(dir, f);
  return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
});

const PAGE_FILES = [...walk('src/app/consulta-digital').filter((f) => /\.(tsx?|css)$/.test(f)), 'src/data/consulta-digital.ts'];
const SOURCE_FILES = [...PAGE_FILES, ...walk('src/consulta'), 'src/data/consulta-rubric.json', ...walk('public/consulta')];

test('the pages carry no price language (only the "prices are given at the shop" line)', () => {
  // Currency symbols or codes, an amount, discounts, offers, quotes. "precio(s)" is allowed only in the sentences below.
  const money = /\$\s?\d|\d\s?(?:USD|dólares?)\b|\bUSD\b|\bB\/\.|\bdólares?\b|descuento|\boferta\b|\bpromoci[oó]n\b|\bcotizaci[oó]n\b|\bgratis por tiempo\b/i;
  const allowedPrice = [
    /los precios solo se dan en el local/gi,
    /no es un precio/gi,
    /no un precio/gi,
    /ni da precios/gi,
    /no da precios/gi,
    /ninguna de las dos da precios/gi,
    /no (?:da|dan) precios ni/gi,
    /sin precios/gi,
    /ni de precio/gi,
  ];
  for (const f of SOURCE_FILES.filter((x) => !x.endsWith('.css'))) {
    // Disclaimers that deny an offer are fine ("No es un avalúo ni una oferta de compra").
    let text = copy(f).replace(/ni una oferta de compra/gi, '');
    assert.doesNotMatch(text, money, `${f} has price language`);
    // The rubric's own sentences are checked by the engine tests; here the visible copy must only mention prices in the allowed ways.
    for (const ok of allowedPrice) text = text.replace(ok, '');
    if (f.startsWith('public/consulta/')) continue; // minified bundles repeat the same texts; the sources are what we read
    assert.doesNotMatch(text, /\bprecios?\b/i, `${f} mentions "precio" outside the allowed sentences`);
  }
});

test('the only buying wording is the approved Buril sentence', () => {
  const approved = 'También compramos oro, y te explicamos cómo lo medimos';
  for (const f of PAGE_FILES.filter((x) => x.endsWith('.ts') || x.endsWith('.tsx'))) {
    // The link to the existing page keeps that page's own name and path.
    const text = copy(f).replace(approved, '').replace(/no es una propuesta de compra/g, '').replace(/\/compro-oro-panama/g, '').replace(/Compro oro en Panamá/g, '');
    assert.doesNotMatch(text, /\bcompramos\b|\bcompro\b|\bcompra\b/i, `${f} has buying wording that Daniel or Dario have not approved`);
  }
  assert.ok(read('src/data/consulta-digital.ts').includes(approved), 'the approved sentence is in the Buril FAQ');
  assert.ok(read('src/data/consulta-rubric.json').includes(approved), 'the approved sentence is in the first tier');
});

test('no Review or AggregateRating markup, and no Offer or price in the page schema', () => {
  for (const f of PAGE_FILES) assert.doesNotMatch(copy(f), /AggregateRating|"@type":\s*"Review"|'@type':\s*'Review'|\bOffer\b|priceCurrency/, f);
});

test('the production pages are indexable and the demos stay noindex', () => {
  for (const f of PAGE_FILES.filter((x) => x.endsWith('.ts') || x.endsWith('.tsx'))) assert.doesNotMatch(copy(f), /noindex|nofollow/i, `${f} must not block indexing`);
  const demos = read('demos/build.mjs');
  assert.match(demos, /X-Robots-Tag: noindex, nofollow/);
  assert.match(demos, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(read('src/app/layout.tsx'), /robots: \{ index: true, follow: true \}/);
});

test('every page has an H1, a canonical, and the three URLs are in the sitemap, llms.txt and the footer', () => {
  for (const f of ['src/app/consulta-digital/page.tsx', 'src/app/consulta-digital/quilate/page.tsx', 'src/app/consulta-digital/buril/page.tsx']) {
    assert.match(read(f), /consultaMetadata\(/, `${f} sets metadata`);
    assert.match(read(f), /<PageHero /, `${f} renders the H1`);
  }
  assert.match(read('src/app/consulta-digital/metadata.ts'), /canonical: path/);
  assert.match(read('src/app/consulta-digital/ConsultaParts.tsx'), /<h1 /);
  const sitemap = read('src/app/sitemap.ts');
  for (const p of ['/consulta-digital', '/consulta-digital/quilate', '/consulta-digital/buril']) {
    assert.ok(sitemap.includes('`${base}' + p + '`'), `sitemap lists ${p}`);
    assert.ok(read('src/components/Footer.tsx').includes(`href="${p}"`), `footer links ${p}`);
  }
  assert.ok(read('scripts/generate-ai-index.mjs').includes('/consulta-digital'), 'the llms.txt generator lists the hub');
  assert.ok(read('public/llms.txt').includes('/consulta-digital'), 'the committed llms.txt lists the hub');
  assert.ok(read('src/components/Header.tsx').includes('href="/consulta-digital"'), 'the header links the hub');
  assert.ok(read('src/app/compro-oro-panama/CompraOroClient.tsx').includes('/consulta-digital/quilate'), '/compro-oro-panama links to Quilate');
});

test('WhatsApp goes through /api/go/whatsapp, never straight to wa.me', () => {
  for (const f of [...PAGE_FILES, ...walk('src/consulta')].filter((x) => !x.endsWith('.css'))) assert.doesNotMatch(copy(f), /wa\.me|api\.whatsapp\.com/, f);
  assert.match(read('src/consulta/ui.js'), /const SHARE_URL = '\/api\/go\/whatsapp'/);
  assert.match(read('src/lib/tracking.ts'), /'consulta-digital'/);
});

test('the islands in public/consulta are what src/consulta builds', (t) => {
  try { execFileSync('node', ['-e', "import('esbuild')"], { cwd: root, stdio: 'ignore' }); } catch { return t.skip('esbuild is not installed here'); }
  execFileSync('node', [join(root, 'scripts/build-consulta-island.mjs'), '--check'], { cwd: root, stdio: 'pipe' });
});
