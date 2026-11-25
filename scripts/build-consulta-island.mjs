#!/usr/bin/env node
// Builds the two interactive islands of /consulta-digital (Quilate and Buril) into public/consulta/.
//   node scripts/build-consulta-island.mjs           write public/consulta/quilate.js and buril.js
//   node scripts/build-consulta-island.mjs --check   fail if the committed files are not what this source builds
//
// Each file is one IIFE: the rubric data (src/data/consulta-rubric.json) first, then the island (src/consulta/*.js)
// with the real engines (src/lib/arqueo/*.ts). Static assets only: no server code, no secrets, nothing stored.
// The page text around the island is server-rendered by Next, so crawlers read it without running this script.
// esbuild comes with the Next/Cloudflare toolchain; the file is committed so a deploy never has to build it.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/consulta');
const rubric = JSON.parse(readFileSync(join(root, 'src/data/consulta-rubric.json'), 'utf8'));
const alias = {
  '@arqueo/quilate': join(root, 'src/lib/arqueo/quilate.ts'),
  '@arqueo/buril': join(root, 'src/lib/arqueo/buril.ts'),
};
// Each island carries only the data it reads: Quilate the Quilate rubric, Buril both (its Gema tab reads stones with Quilate's engine).
const islands = {
  quilate: { quilate: rubric.quilate },
  buril: { quilate: rubric.quilate, buril: { joyeria: rubric.buril.joyeria, reloj: rubric.buril.reloj } },
};

const check = process.argv.includes('--check');
let stale = 0;
for (const [name, data] of Object.entries(islands)) {
  const r = await build({ entryPoints: [join(root, `src/consulta/${name}.js`)], bundle: true, write: false, format: 'iife', minify: true, target: 'es2020', alias, logLevel: 'error' });
  const text = `window.__CONSULTA__=${JSON.stringify(data).replace(/</g, '\\u003c')};\n${r.outputFiles[0].text}`;
  const file = join(out, `${name}.js`);
  if (check) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) { console.error(`stale: public/consulta/${name}.js (run node scripts/build-consulta-island.mjs)`); stale++; }
  } else {
    mkdirSync(out, { recursive: true });
    writeFileSync(file, text);
    console.log(`public/consulta/${name}.js  ${(text.length / 1024).toFixed(1)} KB`);
  }
}
if (stale) process.exit(1);
