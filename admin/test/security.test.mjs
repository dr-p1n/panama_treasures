import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CSP, HSTS, SECURITY_HEADERS } from '../src/lib/security.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the CSP has no unsafe-inline, no unsafe-eval, no wildcard, and no remote origin except the media host for images', () => {
  // The one deliberate widening: a campaign image is shown from the media bucket. Nothing else may leave 'self'.
  const imgSrc = CSP.split('; ').find((d) => d.startsWith('img-src '));
  assert.equal(imgSrc, "img-src 'self' https://media.panamatreasures.com https://panamatreasures.com");
  assert.doesNotMatch(CSP.replace(imgSrc, ''), /unsafe-|\*|https?:/);
  assert.doesNotMatch(imgSrc, /unsafe-|\*|data:|blob:/);
  for (const d of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'"]) {
    assert.ok(CSP.split('; ').includes(d), d);
  }
});

test('public/_headers mirrors the Worker headers exactly (drift fails here)', () => {
  const lines = read('../public/_headers').split('\n').filter((l) => /^\s+\S/.test(l));
  const file = Object.fromEntries(lines.map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  assert.deepEqual(file, { ...SECURITY_HEADERS, 'Strict-Transport-Security': HSTS });
});

test('client code under public/admin never uses innerHTML, eval or inline handlers', () => {
  const dir = new URL('../public/admin/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 0);
  for (const f of files) {
    const src = read(`../public/admin/${f}`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1'); // comments may talk about innerHTML
    assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(|\.setAttribute\(\s*['"]on/i, f);
  }
});

test('the Worker has no npm runtime dependencies and imports no third party', () => {
  const pkg = JSON.parse(read('../package.json'));
  assert.equal(pkg.dependencies, undefined);
  for (const f of readdirSync(new URL('../src/', import.meta.url), { recursive: true })) {
    if (!String(f).endsWith('.js')) continue;
    const src = read(`../src/${f}`);
    for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.match(m[1], /^\.\.?\//, `${f} imports ${m[1]}`);
  }
});
