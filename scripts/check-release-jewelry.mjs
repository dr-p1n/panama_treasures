#!/usr/bin/env node
// Release gate for the jewelry and gems catalog: src/data/jewelry.json may carry pieces only when
// .github/release-allowed-jewelry.txt has a line `public`. Run by .github/workflows/release-gate.yml on pull requests to main and
// by publish-inventory.yml (main only) before it commits. No network, no dependencies.
//
//   node scripts/check-release-jewelry.mjs [--root DIR]     exit 0 = ok, exit 1 = not allowed or unreadable
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || fileURLToPath(new URL('..', import.meta.url));
const fail = (msg) => { console.error(`::error::${msg}`); process.exit(1); };

let pieces;
try { pieces = JSON.parse(readFileSync(`${root}/src/data/jewelry.json`, 'utf8')); }
catch (e) { fail(`src/data/jewelry.json is missing or is not valid JSON (${e.message}).`); }
if (!Array.isArray(pieces)) fail('src/data/jewelry.json must be a JSON array.');

let allowedText;
try { allowedText = readFileSync(`${root}/.github/release-allowed-jewelry.txt`, 'utf8'); }
catch { fail('.github/release-allowed-jewelry.txt is missing.'); }
const isPublic = allowedText.split('\n').map((l) => l.trim()).some((l) => l === 'public');

if (pieces.length && !isPublic) {
  fail(`The jewelry and gems catalog is not approved for production: src/data/jewelry.json lists ${pieces.length} piece(s). To open it, add the line \`public\` to .github/release-allowed-jewelry.txt in a PR that Julio approves; otherwise nothing from the second catalog goes to main.`);
}
console.log(`Jewelry check ok: ${pieces.length} piece(s) in jewelry.json, catalog ${isPublic ? 'public' : 'private'}.`);
