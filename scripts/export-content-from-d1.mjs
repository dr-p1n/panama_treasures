#!/usr/bin/env node
// Export content_records -> the managed literals of src/data/*.ts, then prettier.
//
//   node scripts/export-content-from-d1.mjs                    # real D1 over Cloudflare's REST API
//   node scripts/export-content-from-d1.mjs --sqlite PATH      # a local SQLite file (tests)
//   --root DIR                                                  # a copy of the repo's src/data (tests)
//
// The real D1 needs CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and D1_DATABASE_ID, as the inventory
// exporter does. Only the exported literals change; comments and helper functions around them stay.
// An export with no rows in D1 is left exactly as it is. Needs Node 22.18+.
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { MODULES, REPO, dataPath, replaceLiteral, requireModernNode, runPrettier } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
const QUERY = 'SELECT file, export_name, key, position, data FROM content_records ORDER BY file, export_name, position, key';

async function loadRows() {
  if (arg('--sqlite')) {
    const db = new DatabaseSync(arg('--sqlite'), { readOnly: true });
    const rows = db.prepare(QUERY).all().map((r) => ({ ...r }));
    db.close();
    return rows;
  }
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: database } = process.env;
  for (const [k, v] of Object.entries({ CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: database })) {
    if (!v) throw new Error(`Missing environment variable ${k} (need CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID)`);
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: QUERY }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw new Error(`D1 query failed: HTTP ${res.status} ${JSON.stringify(body.errors || '').slice(0, 400)}`);
  return body.result[0].results;
}

const rows = await loadRows();
if (!rows.length) throw new Error('Export returned 0 content records; refusing to touch the data files.');

const by = new Map();
for (const r of rows) {
  const k = `${r.file}\u0000${r.export_name}`;
  if (!by.has(k)) by.set(k, []);
  let data;
  try { data = JSON.parse(r.data); } catch { throw new Error(`Invalid JSON in ${r.file}/${r.export_name}/${r.key}`); }
  by.get(k).push(data);
}

const changed = [];
for (const mod of MODULES) {
  const path = dataPath(root, mod.file);
  const before = readFileSync(path, 'utf8');
  let src = before;
  for (const spec of mod.exports) {
    const records = by.get(`${mod.file}\u0000${spec.name}`);
    if (!records) continue; // nothing in D1 for this export: leave it alone
    src = replaceLiteral(src, spec.name, spec.kind === 'list' ? records : records[0]);
  }
  if (src !== before) { writeFileSync(path, src); changed.push(path); }
}
runPrettier(changed);
console.error(`Exported ${rows.length} content records; rewrote ${changed.length} file(s) before formatting`);
