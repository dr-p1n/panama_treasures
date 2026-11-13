#!/usr/bin/env node
// Builds the static, shareable demo of the admin: the real UI (admin/public/admin/*) running against an
// in-browser fake API (admin/demo/fake-backend.js), seeded from the real catalog and site copy.
//
//   node admin/demo/build.mjs        ->  admin/demo/dist/index.html   (a full page, for local preview)
//                                        admin/demo/dist/artifact.html (a fragment, for the Artifact tool)
//
// esbuild is build tooling only (it ships with wrangler); the Worker still has no build and no runtime deps.
// Needs Node 22.18+ (it imports src/data/*.ts directly, like scripts/seed-content-from-data.mjs).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';
import { MODULES, assignKeys, dataPath } from '../../scripts/content-modules.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const out = join(here, 'dist');
mkdirSync(out, { recursive: true });

// ── data ──
const watches = JSON.parse(readFileSync(join(repo, 'src/data/watches.json'), 'utf8'));
const items = watches.map((w, i) => ({
  id: w.id, slug: w.slug, kind: 'watch', status: w.status, price_usd: w.priceUsd, sort_order: i + 1, updated_at: 0, sold_at: null,
  brand: w.brand, model: w.model, reference: w.reference || '', movement: w.movement, case_size_mm: w.caseSizeMm || 0,
  has_box: w.hasBox ? 1 : 0, has_papers: w.hasPapers ? 1 : 0,
}));

const content = [];
for (const mod of MODULES) {
  const ns = await import(pathToFileURL(dataPath(repo, mod.file)).href);
  for (const spec of mod.exports) {
    const value = ns[spec.name];
    const records = spec.kind === 'list' ? value : [value];
    const keys = spec.kind === 'list' ? assignKeys(records, spec) : ['main'];
    records.forEach((r, i) => content.push({ file: mod.file, export_name: spec.name, key: keys[i], position: i + 1, data: r }));
  }
}

// ── bundle ──
const bundle = await build({
  entryPoints: [join(here, 'demo-entry.js')],
  bundle: true, write: false, format: 'iife', minify: true, target: 'es2020',
  banner: { js: 'globalThis.__PT_DEMO__=true;' },
});
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(repo, 'admin/public/admin/admin.css'), 'utf8') + '\n' + readFileSync(join(here, 'demo.css'), 'utf8');
const data = JSON.stringify({ items, content }).replace(/</g, '\\u003c').replaceAll(String.fromCharCode(0x2028), ' ').replaceAll(String.fromCharCode(0x2029), ' ');

const title = 'Panel Panama Treasures';
const fragment = `<title>${title}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="robots" content="noindex, nofollow">
<style>
${css}
</style>
<div id="app" class="app" aria-live="polite"><p class="muted">Cargando…</p></div>
<script>window.__PT_DEMO_DATA__ = ${data};</script>
<script>${js}</script>
`;
const page = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
${fragment}</body>
</html>
`;
writeFileSync(join(out, 'artifact.html'), fragment);
writeFileSync(join(out, 'index.html'), page);
console.log(`demo built: ${items.length} watches, ${content.length} copy records, ${(fragment.length / 1024).toFixed(0)} KB`);
