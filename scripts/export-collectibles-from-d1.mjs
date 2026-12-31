#!/usr/bin/env node
// Export the collectibles catalog (coins, banknotes, medals) from D1 -> src/data/collectibles.json and copy the pieces' photos from the
// media bucket into public/images/collectibles/<slug>.<ext>. The third catalog's counterpart of the jewelry export.
//
//   node scripts/export-collectibles-from-d1.mjs                  # real D1 over Cloudflare's REST API and the media host
//   node scripts/export-collectibles-from-d1.mjs --sqlite PATH    # a local SQLite file (tests)
//   --root DIR            a copy of the repo (tests)
//   --media-base URL      where the bucket is served (default https://media.panamatreasures.com)
//
// Only Available and Reserved pieces THAT HAVE A PHOTO are exported; Available ones get a page (src/data/collectibles.ts). There is no
// release gate: a piece reaches the site on the next Publicar. The store's own code (internal_code) and the certificate number are never
// selected, so they cannot reach the site. "No collectibles" is a normal state: the file becomes []. Safe by construction, like the
// jewelry export: a D1 without migration 0035 changes nothing and exits 0, any other failed query throws and writes nothing, and a failed
// photo download keeps the previous photo; no file is ever deleted. Output is deterministic (fixed key order, two-space JSON, trailing
// newline). Needs Node 22.18+.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { REPO, requireModernNode } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
const mediaBase = (arg('--media-base') || 'https://media.panamatreasures.com').replace(/\/$/, '');
const DIR = `${root}/public/images/collectibles`;
const OUT = `${root}/src/data/collectibles.json`;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_RE = /^collectibles\/([a-z0-9-]+)\/([0-9a-f]{12})\.(jpg|png)$/;
const CATEGORIES = ['coin', 'banknote', 'medal'];

const Q = `SELECT i.id, i.slug, i.status, i.price_usd, c.category, c.title_es, c.title_en, c.issuer_country, c.denomination, c.year_text,
  c.year_num, c.mint_mark, c.catalog_ref, c.material, c.fineness, c.weight_g, c.diameter_mm, c.grader, c.grade, p.key AS photo_key, p.ext AS photo_ext
  FROM items i JOIN collectible_specs c ON c.item_id = i.id LEFT JOIN item_photos p ON p.item_id = i.id
  WHERE i.line = 'collectible' AND i.status IN ('Available', 'Reserved') ORDER BY i.sort_order, i.id`;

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
  // Migration 0035 not applied on this D1 yet: there are no collectibles to publish, and the committed files stay as they are.
  if (/no such table: (collectible_specs|item_photos)|no such column: i\.line/i.test(`${err.message} ${err.raw || ''}`)) {
    console.error('No collectible_specs table yet (migration 0035 not applied): collectibles export skipped, files unchanged.');
    process.exit(0);
  }
  throw err;
}

mkdirSync(DIR, { recursive: true });
const sha = (b) => createHash('sha256').update(b).digest('hex');
let copied = 0;
let current = 0;
let skipped = 0;
let noPhoto = 0;

/** The site path of a piece's photo, copying it from the bucket when the file on disk is not the uploaded one. '' when it has none. */
async function photoFor(r) {
  if (!r.photo_key) return '';
  const onDisk = ['jpg', 'png'].find((e) => existsSync(`${DIR}/${r.slug}.${e}`));
  const previous = onDisk ? `/images/collectibles/${r.slug}.${onDisk}` : '';
  const m = KEY_RE.exec(r.photo_key);
  if (!m || m[1] !== r.slug || m[3] !== r.photo_ext) {
    console.error(`Skipped photo of ${r.slug}: unexpected key ${r.photo_key}`); skipped++;
    return previous;
  }
  const site = `/images/collectibles/${r.slug}.${r.photo_ext}`;
  const target = `${DIR}/${r.slug}.${r.photo_ext}`;
  if (existsSync(target) && sha(readFileSync(target)).startsWith(m[2])) { current++; return site; }
  try {
    const res = await fetch(`${mediaBase}/${r.photo_key}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!(r.photo_ext === 'png' ? isPng(bytes) : isJpg(bytes))) throw new Error(`not a real ${r.photo_ext.toUpperCase()}`);
    if (!sha(bytes).startsWith(m[2])) throw new Error('does not match its content hash');
    writeFileSync(target, bytes);
    copied++;
    return site;
  } catch (err) {
    console.error(`Skipped photo of ${r.slug}: ${err.message}; ${previous ? 'the previous photo stays' : 'the piece waits for the next publish'}`); skipped++;
    return previous;
  }
}

const out = [];
for (const r of rows) {
  if (!CATEGORIES.includes(r.category) || !SLUG_RE.test(r.slug)) { console.error(`Skipped ${r.id}: unexpected category or slug`); skipped++; continue; }
  const image = await photoFor(r);
  if (!image) { noPhoto++; continue; }
  out.push({
    id: r.id, slug: r.slug, category: r.category, titleEs: r.title_es, titleEn: r.title_en || '', country: r.issuer_country || '',
    denomination: r.denomination || '', year: r.year_text || '', yearNum: r.year_num ?? null, mintMark: r.mint_mark || '', catalogRef: r.catalog_ref || '',
    material: r.material || '', fineness: r.fineness ?? null, weightG: r.weight_g, diameterMm: r.diameter_mm || 0,
    grader: r.grader || 'none', grade: r.grade || '', status: r.status, priceUsd: r.price_usd, image,
  });
}

const text = `${JSON.stringify(out, null, 2)}\n`;
const changed = !existsSync(OUT) || readFileSync(OUT, 'utf8') !== text;
if (changed) writeFileSync(OUT, text);
console.error(`Exported ${out.length} collectible(s) (${changed ? 'changed' : 'unchanged'}); without photo: ${noPhoto}; photos: ${copied} copied, ${current} current, ${skipped} skipped.`);
