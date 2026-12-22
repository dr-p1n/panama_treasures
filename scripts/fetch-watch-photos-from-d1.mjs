#!/usr/bin/env node
// Copy the watch photos uploaded from the admin into the site: D1 `item_photos` -> public/images/watches/catalog/<slug>.<ext>,
// the back of the watch, `item_photos_back` (migration 0019) -> <slug>.back.<ext>, and the optional side view and detail,
// `item_photos_side` / `item_photos_detail` (migration 0023) -> <slug>.side.<ext> / <slug>.detail.<ext>.
//
//   node scripts/fetch-watch-photos-from-d1.mjs                  # real D1 (REST API) and the media host
//   node scripts/fetch-watch-photos-from-d1.mjs --sqlite PATH    # a local SQLite file (tests)
//   --root DIR            a copy of the repo (tests)
//   --media-base URL      where the bucket is served (default https://media.panamatreasures.com)
//
// The importer (scripts/import-catalog-csv.py) looks for a real photo at public/images/watches/catalog/<slug>.png or .jpg,
// so this runs BEFORE it in the publish job. A piece photographed in the admin overrides the file the repo already had: the
// other extension is removed so there is never an ambiguity about which picture is live. A file whose content hash already
// matches the object's name is not downloaded again, so an unchanged D1 changes nothing on disk.
// The back, the side view and the detail are the next pictures of the piece's page; the importer adds them to `images` after the front, in that order.
// Without migration 0019 / 0023 those photos are skipped and the fronts are copied as always.
// scripts/photo-overrides/<hash>.<ext> is the retouched copy (white background) of the upload whose key carries that hash: it is
// published instead of the upload. A new photo of the piece has a new hash, so it is published as it was uploaded.
// Safe by construction: a failed download, a bad type or a missing table (migration 0010 not applied yet) skips that piece and
// never deletes anything, so a bucket outage cannot empty the catalog. Needs Node 22.18+.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { REPO, requireModernNode } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
const mediaBase = (arg('--media-base') || 'https://media.panamatreasures.com').replace(/\/$/, '');
const DIR = `${root}/public/images/watches/catalog`;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Front: watches/<slug>/<hash>.<ext> -> <slug>.<ext>. Back: watches/<slug>/back-<hash>.<ext> -> <slug>.back.<ext> (a dot never appears in a slug).
const SIDES = {
  front: { re: /^watches\/([a-z0-9-]+)\/([0-9a-f]{12})\.(jpg|png)$/, name: (slug, ext) => `${slug}.${ext}`, table: 'item_photos' },
  back: { re: /^watches\/([a-z0-9-]+)\/back-([0-9a-f]{12})\.(jpg|png)$/, name: (slug, ext) => `${slug}.back.${ext}`, table: 'item_photos_back', migration: '0019' },
  side: { re: /^watches\/([a-z0-9-]+)\/side-([0-9a-f]{12})\.(jpg|png)$/, name: (slug, ext) => `${slug}.side.${ext}`, table: 'item_photos_side', migration: '0023' },
  detail: { re: /^watches\/([a-z0-9-]+)\/detail-([0-9a-f]{12})\.(jpg|png)$/, name: (slug, ext) => `${slug}.detail.${ext}`, table: 'item_photos_detail', migration: '0023' },
};
const queryFor = (table) => `SELECT i.slug, p.key, p.ext FROM ${table} p JOIN items i ON i.id = p.item_id WHERE i.kind = 'watch' ORDER BY i.slug`;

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

const isPng = (b) => b.length > 24 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG';
const isJpg = (b) => b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

const missingTable = (err, table) => new RegExp(`no such table: ${table}`, 'i').test(`${err.message} ${err.raw || ''}`);

let fronts;
try {
  fronts = await query(queryFor('item_photos'));
} catch (err) {
  // Migration 0010 not applied on this D1 yet: nothing was ever uploaded, so there is nothing to copy. Any other failure is real.
  if (missingTable(err, 'item_photos')) {
    console.error('No item_photos table yet (migration 0010 not applied): no uploaded photos to copy.');
    process.exit(0);
  }
  throw err;
}
const others = {};
for (const side of ['back', 'side', 'detail']) {
  others[side] = [];
  try {
    others[side] = await query(queryFor(SIDES[side].table));
  } catch (err) {
    // Migration 0019 (back) / 0023 (side, detail) not applied yet: no watch has that photo, the others below are copied as always.
    if (!missingTable(err, SIDES[side].table)) throw err;
    console.error(`No ${SIDES[side].table} table yet (migration ${SIDES[side].migration} not applied): no ${side} photos to copy.`);
  }
}

mkdirSync(DIR, { recursive: true });
let wrote = 0;
let same = 0;
let skipped = 0;
for (const [side, rows] of [['front', fronts], ['back', others.back], ['side', others.side], ['detail', others.detail]]) {
  const { re, name } = SIDES[side];
  for (const r of rows) {
    const m = re.exec(r.key);
    if (!m || m[1] !== r.slug || m[3] !== r.ext || !SLUG_RE.test(r.slug)) { console.error(`Skipped ${r.slug}: unexpected photo key ${r.key}`); skipped++; continue; }
    const target = `${DIR}/${name(r.slug, r.ext)}`;
    const other = `${DIR}/${name(r.slug, r.ext === 'png' ? 'jpg' : 'png')}`;
    const override = `${root}/scripts/photo-overrides/${m[2]}.${r.ext}`;
    if (existsSync(override)) {
      const retouched = readFileSync(override);
      if (existsSync(target) && retouched.equals(readFileSync(target))) same++;
      else { writeFileSync(target, retouched); wrote++; }
      if (existsSync(other)) rmSync(other);
      continue;
    }
    if (existsSync(target) && createHash('sha256').update(readFileSync(target)).digest('hex').startsWith(m[2])) {
      if (existsSync(other)) rmSync(other); // the uploaded photo wins over a leftover of the other type
      same++;
      continue;
    }
    let bytes;
    try {
      const res = await fetch(`${mediaBase}/${r.key}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (err) { console.error(`Skipped ${r.slug}: could not download ${r.key} (${err.message}); the previous photo stays`); skipped++; continue; }
    if (!(r.ext === 'png' ? isPng(bytes) : isJpg(bytes))) { console.error(`Skipped ${r.slug}: ${r.key} is not a real ${r.ext.toUpperCase()}`); skipped++; continue; }
    if (!createHash('sha256').update(bytes).digest('hex').startsWith(m[2])) { console.error(`Skipped ${r.slug}: ${r.key} does not match its content hash`); skipped++; continue; }
    writeFileSync(target, bytes);
    if (existsSync(other)) rmSync(other);
    wrote++;
  }
}
console.error(`Watch photos: ${wrote} copied, ${same} already current, ${skipped} skipped (of ${fronts.length + others.back.length + others.side.length + others.detail.length}).`);
