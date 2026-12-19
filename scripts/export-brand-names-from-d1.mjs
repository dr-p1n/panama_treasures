#!/usr/bin/env node
// Export how the site spells each watch brand and which brands are sold: D1 `brand_names` (edited in the admin, Relojes > Nombres de marcas)
// -> scripts/_brand-names.json, { KEY: { display, enabled } }. The importer (scripts/import-catalog-csv.py) reads that file; without it, it uses its built-in map.
//
//   node scripts/export-brand-names-from-d1.mjs                  # real D1 over Cloudflare's REST API
//   node scripts/export-brand-names-from-d1.mjs --sqlite PATH    # a local SQLite file (tests)
//   --root DIR            a copy of the repo (tests)
//
// Safe by construction: a D1 without migrations 0020 and 0021 (no brand_names table, or no `enabled` column) changes nothing and exits 0, and any other failed query throws
// and writes nothing, so a D1 outage can never blank the names. Output is deterministic (keys sorted, two-space JSON, trailing newline). Needs Node 22.18+.
import { writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { REPO, requireModernNode } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
const OUT = `${root}/scripts/_brand-names.json`;
const Q = `SELECT key, display, enabled FROM brand_names ORDER BY key`;

async function query(sql) {
  if (arg('--sqlite')) {
    const db = new DatabaseSync(arg('--sqlite'), { readOnly: true });
    try { return db.prepare(sql).all().map((r) => ({ ...r })); } finally { db.close(); }
  }
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: database } = process.env;
  for (const [k, v] of Object.entries({ CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: database })) {
    if (!v) throw new Error(`Missing environment variable ${k} (need CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID)`);
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw Object.assign(new Error(`D1 query failed: HTTP ${res.status} ${JSON.stringify(body.errors || '').slice(0, 400)}`), { raw: JSON.stringify(body) });
  return body.result[0].results;
}

let rows;
try {
  rows = await query(Q);
} catch (err) {
  // Without migration 0021 there is no `enabled` column: exporting the names alone would switch the excluded brands back on, so nothing is exported.
  if (/no such (table: brand_names|column: enabled)/i.test(`${err.message} ${err.raw || ''}`)) {
    console.error('No brand_names table with an `enabled` column yet (migrations 0020 and 0021 not applied): brand names not exported, the importer keeps its built-in map.');
    process.exit(0);
  }
  throw err;
}
const names = Object.fromEntries(rows.map((r) => [r.key, { display: r.display, enabled: Boolean(r.enabled) }]));
writeFileSync(OUT, `${JSON.stringify(names, null, 2)}\n`);
console.error(`Brand names: ${rows.length} exported to scripts/_brand-names.json.`);
