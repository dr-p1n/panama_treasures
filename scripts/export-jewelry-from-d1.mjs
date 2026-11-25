#!/usr/bin/env node
// Export the jewelry and gems catalog from D1 -> src/data/jewelry.json (+ src/data/jewelry-count.json) and copy the pieces' photos
// from the media bucket into public/images/jewelry/<slug>.<ext>. The second catalog's counterpart of the watch export.
//
//   node scripts/export-jewelry-from-d1.mjs                  # real D1 over Cloudflare's REST API and the media host
//   node scripts/export-jewelry-from-d1.mjs --sqlite PATH    # a local SQLite file (tests)
//   --root DIR            a copy of the repo (tests)
//   --respect-release-gate  on main: do nothing unless .github/release-allowed-jewelry.txt has the line `public` (see below)
//   --media-base URL      where the bucket is served (default https://media.panamatreasures.com)
//
// Only Available and Reserved pieces are exported; Available ones get a page (src/data/jewelry.ts). "No jewelry" is a normal state: the
// file becomes []. Safe by construction: a D1 without migration 0013 (no jewelry_specs table) changes nothing and exits 0, any other
// failed query throws and writes nothing, and a failed photo download keeps the previous photo; nothing is ever deleted, so a bucket or
// D1 outage cannot empty the site. With --respect-release-gate (production only) a catalog that is not approved as public is not exported
// at all: a piece loaded in the admin before its photos exist never reaches jewelry.json, so it cannot trip the release check (and stop
// Publicar for the watches and the campaigns) or open /jewelry by accident. Output is deterministic (fixed key order, two-space JSON, trailing newline). Needs Node 22.18+.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { REPO, requireModernNode } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
const mediaBase = (arg('--media-base') || 'https://media.panamatreasures.com').replace(/\/$/, '');
if (process.argv.includes('--respect-release-gate')) {
  let allowed = '';
  try { allowed = readFileSync(`${root}/.github/release-allowed-jewelry.txt`, 'utf8'); } catch { /* missing = not approved */ }
  if (!allowed.split('\n').some((l) => l.trim() === 'public')) {
    console.error('Jewelry catalog is not approved for production (.github/release-allowed-jewelry.txt has no `public` line): jewelry export skipped, files unchanged.');
    process.exit(0);
  }
}
const DIR = `${root}/public/images/jewelry`;
const OUT = `${root}/src/data/jewelry.json`;
const COUNT = `${root}/src/data/jewelry-count.json`;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_RE = /^jewelry\/([a-z0-9-]+)\/([0-9a-f]{12})\.(jpg|png)$/;
const CATEGORIES = ['ring', 'necklace', 'bracelet', 'earrings', 'pendant', 'chain', 'gem', 'other'];

const Q = `SELECT i.id, i.slug, i.status, i.price_usd, j.category, j.title_es, j.title_en, j.reference, j.material, j.weight_g, j.stones,
  j.has_certificate, j.has_box, p.key AS photo_key, p.ext AS photo_ext
  FROM items i JOIN jewelry_specs j ON j.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id
  WHERE i.kind IN ('jewelry', 'gem') AND i.status IN ('Available', 'Reserved') ORDER BY i.sort_order, i.id`;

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

let rows;
try {
  rows = await query(Q);
} catch (err) {
  // Migration 0013 not applied on this D1 yet: there is no jewelry to publish, and the committed files stay as they are.
  if (/no such table: (jewelry_specs|item_photos)/i.test(`${err.message} ${err.raw || ''}`)) {
    console.error('No jewelry_specs table yet (migration 0013 not applied): jewelry export skipped, files unchanged.');
    process.exit(0);
  }
  throw err;
}

mkdirSync(DIR, { recursive: true });
const sha = (b) => createHash('sha256').update(b).digest('hex');
let copied = 0;
let current = 0;
let skipped = 0;

/** The site path of a piece's photo, copying it from the bucket when the file on disk is not the uploaded one. '' when it has none. */
async function photoFor(r) {
  const onDisk = ['jpg', 'png'].map((e) => `${DIR}/${r.slug}.${e}`).find((f) => existsSync(f));
  if (!r.photo_key) return onDisk ? `/images/jewelry/${onDisk.split('/').pop()}` : '';
  const m = KEY_RE.exec(r.photo_key);
  if (!m || m[1] !== r.slug || m[3] !== r.photo_ext || !SLUG_RE.test(r.slug)) {
    console.error(`Skipped photo of ${r.slug}: unexpected key ${r.photo_key}`); skipped++;
    return onDisk ? `/images/jewelry/${onDisk.split('/').pop()}` : '';
  }
  const target = `${DIR}/${r.slug}.${r.photo_ext}`;
  if (existsSync(target) && sha(readFileSync(target)).startsWith(m[2])) { current++; return `/images/jewelry/${r.slug}.${r.photo_ext}`; }
  try {
    const res = await fetch(`${mediaBase}/${r.photo_key}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!(r.photo_ext === 'png' ? isPng(bytes) : isJpg(bytes))) throw new Error(`not a real ${r.photo_ext.toUpperCase()}`);
    if (!sha(bytes).startsWith(m[2])) throw new Error('does not match its content hash');
    writeFileSync(target, bytes);
    copied++;
    return `/images/jewelry/${r.slug}.${r.photo_ext}`;
  } catch (err) {
    console.error(`Skipped photo of ${r.slug}: ${err.message}; the previous photo stays`); skipped++;
    return onDisk ? `/images/jewelry/${onDisk.split('/').pop()}` : '';
  }
}

const out = [];
for (const r of rows) {
  if (!CATEGORIES.includes(r.category) || !SLUG_RE.test(r.slug)) { console.error(`Skipped ${r.id}: unexpected category or slug`); skipped++; continue; }
  out.push({
    id: r.id, slug: r.slug, category: r.category, titleEs: r.title_es, titleEn: r.title_en || '', reference: r.reference || '',
    material: r.material || '', weightG: r.weight_g, stones: r.stones || '', hasCertificate: Boolean(r.has_certificate), hasBox: Boolean(r.has_box),
    status: r.status, priceUsd: r.price_usd, image: await photoFor(r),
  });
}

const write = (path, text) => {
  const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (before === text) return false;
  writeFileSync(path, text);
  return true;
};
const changed = write(OUT, `${JSON.stringify(out, null, 2)}\n`);
write(COUNT, `${JSON.stringify({ listed: out.filter((p) => p.status === 'Available').length }, null, 2)}\n`);
console.error(`Exported ${out.length} jewelry piece(s) (${changed ? 'changed' : 'unchanged'}); photos: ${copied} copied, ${current} current, ${skipped} skipped.`);
