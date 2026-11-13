#!/usr/bin/env node
// One-off (idempotent) seed: the managed exports of src/data/*.ts -> content_records in D1.
//
//   node scripts/seed-content-from-data.mjs --out /tmp/content-seed.sql
//   npx wrangler d1 execute pt-inventory --remote --config wrangler.d1.toml --file /tmp/content-seed.sql
//   node scripts/seed-content-from-data.mjs --sqlite /tmp/pt.db        # a local SQLite file (tests)
//
// Every statement is INSERT OR IGNORE: running it again adds nothing and never overwrites a copy edit made
// in the admin since. Migrations must already be applied. Needs Node 22.18+.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { MODULES, REPO, assignKeys, dataPath, requireModernNode } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
const nowMs = Date.now();

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function rows() {
  const out = [];
  for (const mod of MODULES) {
    const ns = await import(pathToFileURL(dataPath(root, mod.file)).href);
    for (const spec of mod.exports) {
      const value = ns[spec.name];
      if (value === undefined) throw new Error(`${mod.file}.ts does not export ${spec.name}`);
      const records = spec.kind === 'list' ? value : [value];
      const keys = spec.kind === 'list' ? assignKeys(records, spec) : ['main'];
      records.forEach((r, i) => out.push({ file: mod.file, export_name: spec.name, key: keys[i], position: i + 1, data: JSON.stringify(r) }));
    }
  }
  return out;
}

const all = await rows();
const sqlFor = (r) =>
  `INSERT OR IGNORE INTO content_records (file, export_name, key, position, data, updated_at, updated_by) VALUES (${q(r.file)}, ${q(r.export_name)}, ${q(r.key)}, ${r.position}, ${q(r.data)}, ${nowMs}, 'seed');`;
const metaSql = `INSERT OR IGNORE INTO meta (key, value) VALUES ('last_change_at', '${nowMs}');`;

if (arg('--sqlite')) {
  const db = new DatabaseSync(arg('--sqlite'));
  for (const r of all) db.exec(sqlFor(r));
  db.exec(metaSql);
  db.close();
  console.error(`Seeded ${all.length} content records into ${arg('--sqlite')}`);
} else {
  const sql = [...all.map(sqlFor), metaSql].join('\n') + '\n';
  if (arg('--out')) { writeFileSync(arg('--out'), sql); console.error(`Wrote ${arg('--out')}: ${all.length} content records`); }
  else process.stdout.write(sql);
}
