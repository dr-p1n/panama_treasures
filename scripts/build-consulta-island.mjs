#!/usr/bin/env node
// Builds the two interactive islands of /consulta-digital (Quilate and Buril) into public/consulta/.
//   node scripts/build-consulta-island.mjs           write public/consulta/quilate.js and buril.js
//   node scripts/build-consulta-island.mjs --check   fail if the committed files were built from different sources
//
// Each file is one IIFE: the rubric data (src/data/consulta-rubric.json) first, then the island (src/consulta/*.js)
// with the real engines (src/lib/arqueo/*.ts). Static assets only: no server code, no secrets, nothing stored.
// The page text around the island is server-rendered by Next, so crawlers read it without running this script.
// esbuild comes with the Next/Cloudflare toolchain; the file is committed so a deploy never has to build it. The first line of each
// file is a hash of its inputs (island sources, engines, rubric, this script), so --check does not depend on the esbuild version.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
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

const inputs = (name) => [
  ...readdirSync(join(root, 'src/consulta')).filter((f) => f === `${name}.js` || f === 'ui.js').map((f) => `src/consulta/${f}`),
  'src/lib/arqueo/quilate.ts', 'src/lib/arqueo/buril.ts', 'src/lib/arqueo/shared.ts', 'src/data/consulta-rubric.json', 'scripts/build-consulta-island.mjs',
];
const stamp = (name) => {
  const h = createHash('sha256');
  for (const f of inputs(name).sort()) h.update(`${f}\n${readFileSync(join(root, f), 'utf8')}\n`);
  return `/* consulta-island ${name} ${h.digest('hex').slice(0, 16)} */`;
};

const check = process.argv.includes('--check');
let stale = 0;
for (const [name, data] of Object.entries(islands)) {
  const r = await build({ entryPoints: [join(root, `src/consulta/${name}.js`)], bundle: true, write: false, format: 'iife', minify: true, target: 'es2020', alias, logLevel: 'error' });
  const text = `${stamp(name)}\nwindow.__CONSULTA__=${JSON.stringify(data).replace(/</g, '\\u003c')};\n${r.outputFiles[0].text}`;
  const file = join(out, `${name}.js`);
  if (check) {
    if (!existsSync(file) || readFileSync(file, 'utf8').split('\n')[0] !== stamp(name)) { console.error(`stale: public/consulta/${name}.js (run node scripts/build-consulta-island.mjs)`); stale++; }
  } else {
    mkdirSync(out, { recursive: true });
    writeFileSync(file, text);
    console.log(`public/consulta/${name}.js  ${(text.length / 1024).toFixed(1)} KB`);
  }
}
if (stale) process.exit(1);
