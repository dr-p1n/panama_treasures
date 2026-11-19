#!/usr/bin/env node
// Builds the four demo sites that go to workers.dev as assets-only Workers (no server code, no secrets):
//   quilate   the Quilate engine + draft rubric from the Quilate branch, black and gold
//   buril     the Buril engine + draft rubric, black and gold
//   clientes  the invite-only VIP client portal, simulated, black and gold
//   admin     the static admin demo (admin/demo), black and silver
//
//   node demos/build.mjs --arqueo <dir with src/lib/arqueo, migrations, db, scripts/build-seed.mjs>
//
// Output: demos/dist/<name>/ (index.html, app.js, data.js, site.css, _headers). Needs Node 22.18+.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const arqueo = resolve(arg('--arqueo') || join(repo, '..', 'panama-treasures-v11-442d2d'));
if (!existsSync(join(arqueo, 'src/lib/arqueo/quilate.ts'))) throw new Error(`no Quilate engine under ${arqueo}`);

const dist = join(here, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const alias = {
  '@arqueo/quilate': join(arqueo, 'src/lib/arqueo/quilate.ts'),
  '@arqueo/buril': join(arqueo, 'src/lib/arqueo/buril.ts'),
  '@arqueo/db': join(arqueo, 'src/lib/arqueo/db.ts'),
};
const stubs = {
  name: 'stubs',
  setup(b) {
    b.onResolve({ filter: /^@cloudflare\/next-on-pages$/ }, () => ({ path: join(here, 'src/stubs/next-on-pages.js') }));
    b.onResolve({ filter: /runtime-env$/ }, () => ({ path: join(here, 'src/stubs/runtime-env.js') }));
  },
};

// ── 1. the rubric, loaded the way the real app loads it ──
const tmp = join(dist, '.tmp');
mkdirSync(tmp, { recursive: true });
await build({ entryPoints: [join(here, 'src/rubric-extract.ts')], outfile: join(tmp, 'extract.mjs'), bundle: true, platform: 'node', format: 'esm', alias, plugins: [stubs], logLevel: 'error' });
const { extract } = await import(pathToFileURL(join(tmp, 'extract.mjs')).href);
const rubric = await extract(arqueo);
rmSync(tmp, { recursive: true, force: true });

// ── 2. data for the VIP portal: eight pieces from the current catalog (an example selection) ──
const watches = JSON.parse(readFileSync(join(repo, 'src/data/watches.json'), 'utf8'));
// Pieces docs/chatv15-kickoff.md lists as having a wrong photo or label are left out of the example selection.
const KNOWN_ISSUES = new Set(['116655', '3765', '116200', 'ST796.0811']);
const chosen = watches.filter((w) => w.status === 'Available' && !KNOWN_ISSUES.has(w.reference)).sort((a, b) => b.priceUsd - a.priceUsd).slice(0, 8);
const photoDir = join(dist, '.photos');
execFileSync('python3', [join(here, 'make-photos.py'), repo, photoDir, ...chosen.map((w) => w.slug)], { stdio: 'inherit' });
const pieces = chosen.map((w) => ({
  id: w.id,
  title: [w.brand, w.model, w.reference].filter(Boolean).join(' '),
  priceUsd: w.priceUsd,
  photo: `data:image/webp;base64,${readFileSync(join(photoDir, `${w.slug}.webp`)).toString('base64')}`,
}));
rmSync(photoDir, { recursive: true, force: true });

// ── 3. the sites ──
const css = readFileSync(join(here, 'src/site.css'), 'utf8');
const HEADERS = (extra = '') => `/*
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'${extra}
`;
const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@300;400;600&family=Roboto:wght@400;500&display=swap">';
const page = ({ title, description }) => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="description" content="${description}">
<meta name="theme-color" content="#0a0a0a">
<title>${title}</title>
${FONTS}
<link rel="stylesheet" href="/site.css">
</head>
<body>
<div id="app"><p style="padding:24px;color:#a8a5a0">Cargando…</p></div>
<noscript><p style="padding:24px">Esta vista previa necesita JavaScript.</p></noscript>
<script src="/data.js"></script>
<script src="/app.js"></script>
</body>
</html>
`;

async function site(name, entry, data, meta) {
  const dir = join(dist, name);
  mkdirSync(dir, { recursive: true });
  const out = await build({ entryPoints: [join(here, 'src', entry)], bundle: true, write: false, format: 'iife', minify: true, target: 'es2020', alias, logLevel: 'error' });
  writeFileSync(join(dir, 'app.js'), out.outputFiles[0].text);
  writeFileSync(join(dir, 'data.js'), `window.__DEMO__=${JSON.stringify(data).replace(/</g, '\\u003c')};`);
  writeFileSync(join(dir, 'site.css'), css);
  writeFileSync(join(dir, 'index.html'), page(meta));
  writeFileSync(join(dir, '_headers'), HEADERS());
  return dir;
}

await site('quilate', 'quilate.js', { quilate: rubric.quilate }, { title: 'El algoritmo de Daniel · Panama Treasures', description: 'Vista previa: comparte tu mercancía y te responderemos. Los precios solo se dan en el local.' });
await site('buril', 'buril.js', { quilate: rubric.quilate, buril: { joyeria: { rubric: rubric.buril.joyeria.rubric, form: rubric.buril.joyeria.form }, reloj: { rubric: rubric.buril.reloj.rubric, form: rubric.buril.reloj.form } } }, { title: 'El workshop de Dario · Panama Treasures', description: 'Vista previa: comparte tu mercancía con Daniel y te responderemos. Los precios solo se dan en el local.' });
await site('clientes', 'clientes.js', { clientes: { code: 'INVITACION', pieces } }, { title: 'Clientes privados · Panama Treasures', description: 'Vista previa del portal privado para clientes VIP.' });

// admin: the static demo, split into files so the strict script CSP can stay on
const adminDist = join(repo, 'admin/demo/dist');
if (!existsSync(join(adminDist, 'site/app.js'))) throw new Error('run `node admin/demo/build.mjs` first (it writes admin/demo/dist/site)');
cpSync(join(adminDist, 'site'), join(dist, 'admin'), { recursive: true });
writeFileSync(join(dist, 'admin/_headers'), HEADERS());

console.log('built:', ['quilate', 'buril', 'clientes', 'admin'].join(', '), '->', dist);
