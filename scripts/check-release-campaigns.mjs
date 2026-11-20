#!/usr/bin/env node
// Release gate: src/data/campaigns.json may only carry campaigns whose slug is listed in
// .github/release-allowed-campaigns.txt. Run by .github/workflows/release-gate.yml on pull requests to main and
// by publish-inventory.yml (main only) before it commits. No network, no dependencies.
//
//   node scripts/check-release-campaigns.mjs [--root DIR]     exit 0 = ok, exit 1 = not allowed or unreadable
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || fileURLToPath(new URL('..', import.meta.url));
const fail = (msg) => { console.error(`::error::${msg}`); process.exit(1); };

let campaigns;
try { campaigns = JSON.parse(readFileSync(`${root}/src/data/campaigns.json`, 'utf8')); }
catch (e) { fail(`src/data/campaigns.json is missing or is not valid JSON (${e.message}).`); }
if (!Array.isArray(campaigns)) fail('src/data/campaigns.json must be a JSON array.');

let allowedText;
try { allowedText = readFileSync(`${root}/.github/release-allowed-campaigns.txt`, 'utf8'); }
catch { fail('.github/release-allowed-campaigns.txt is missing.'); }
const allowed = new Set(allowedText.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));

const slugs = campaigns.map((c) => (c && typeof c.slug === 'string' ? c.slug : null));
if (slugs.includes(null)) fail('A campaign in src/data/campaigns.json has no slug.');
const blocked = slugs.filter((s) => !allowed.has(s));
if (blocked.length) {
  fail(`Campaign(s) not approved for production: ${blocked.join(', ')}. To launch one, add its slug to .github/release-allowed-campaigns.txt in a PR that Julio approves; otherwise set it back to draft in the admin.`);
}
console.log(`Campaigns check ok: ${campaigns.length} in campaigns.json, ${allowed.size} allowed.`);
