// A sold piece is a record, not a listing: it has a page and an archive entry but never a price, a buying Offer, or a
// place in the collection, /catalog, the feed, compare or the related pieces.
//   node --test scripts/test-sold-pieces.mjs        (Node 22.18 or newer: it imports a .ts file)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { soldWatches, isPubliclyListed, soldMonth, soldOffer, brandSlug } from '../src/lib/sold.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const src = (p) => readFileSync(join(ROOT, p), 'utf8');
const piece = (o) => ({ id: 'pt-1', slug: 'a', brand: 'Rolex', model: 'M', reference: 'R', status: 'Available', ...o });

test('A: soldWatches keeps only Sold, newest first, undated last, ties by id', () => {
  const list = [
    piece({ id: 'pt-3', status: 'Sold', soldAt: '2026-10-02' }),
    piece({ id: 'pt-2', status: 'Available' }),
    piece({ id: 'pt-4', status: 'Sold', soldAt: '2026-11-15' }),
    piece({ id: 'pt-5', status: 'Sold' }),
    piece({ id: 'pt-1', status: 'Reserved' }),
  ];
  assert.deepEqual(soldWatches(list).map((w) => w.id), ['pt-4', 'pt-3', 'pt-5']);
});

test('B: only Available and Sold get a public URL; Reserved stays unlisted', () => {
  assert.equal(isPubliclyListed({ status: 'Available' }), true);
  assert.equal(isPubliclyListed({ status: 'Sold' }), true);
  assert.equal(isPubliclyListed({ status: 'Reserved' }), false);
});

test('C: soldMonth is a month in either language, empty for a missing or bad day', () => {
  assert.equal(soldMonth('2026-11-15', 'es'), 'noviembre de 2026');
  assert.equal(soldMonth('2026-03-01', 'en'), 'March 2026');
  for (const bad of [undefined, '', '2026-13-01', 'nope', '2026-11']) assert.equal(soldMonth(bad, 'en'), '');
});

test('D: the sold Offer says SoldOut and carries nothing to buy', () => {
  const offer = soldOffer('https://x.test', 'slug-1');
  assert.equal(offer.availability, 'https://schema.org/SoldOut');
  for (const k of ['price', 'priceCurrency', 'priceValidUntil', 'shippingDetails', 'hasMerchantReturnPolicy']) assert.ok(!(k in offer), k);
  assert.equal(brandSlug('TAG Heuer'), 'tag-heuer');
});

test('E: the sold page and the archive never touch a price', () => {
  for (const f of ['src/app/product/[slug]/SoldPieceClient.tsx', 'src/app/sold/SoldClient.tsx', 'src/app/sold/page.tsx', 'src/lib/sold.ts']) {
    assert.ok(!/priceUsd|formatPrice|toLocaleString|\bprice\b/i.test(src(f).replace(/\/\/.*$/gm, '')), `${f} mentions a price`);
  }
  const page = src('src/app/product/[slug]/page.tsx');
  const soldPage = page.slice(page.indexOf('function SoldPage'));
  assert.ok(!/priceUsd|priceValidUntil|hasMerchantReturnPolicy|shippingDetails/.test(soldPage), 'sold JSON-LD carries a buying term');
});

test('F: every public listing still filters to Available', () => {
  const guards = [
    ['src/app/collection/CollectionClient.tsx', /status === 'Available'/],
    ['src/app/watches/[brand]/page.tsx', /status === 'Available'/],
    ['src/app/catalog/page.tsx', /catalogPieces\(/],
    ['src/app/campaigns/[slug]/page.tsx', /status === 'Available'/],
    ['src/data/watches.ts', /w\.status === 'Available'/],
    ['src/app/compare/CompareClient.tsx', /status === 'Available'/],
    ['scripts/generate-ai-index.mjs', /status === 'Available'/],
  ];
  for (const [f, re] of guards) assert.match(src(f), re, `${f} lost its Available filter`);
});

test('G: the feed leaves a sold piece out and llms.txt points to /sold', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sold-'));
  mkdirSync(join(dir, 'src/data'), { recursive: true });
  mkdirSync(join(dir, 'public'), { recursive: true });
  const base = { brand: 'Rolex', model: 'Sub', reference: '1', movement: 'Automatic', caseSizeMm: 40, priceUsd: 9000, hasBox: true, hasPapers: true, images: ['/i.png'], featured: false };
  writeFileSync(join(dir, 'src/data/watches.json'), JSON.stringify([
    { ...base, id: 'pt-1', slug: 'for-sale', status: 'Available' },
    { ...base, id: 'pt-2', slug: 'gone', status: 'Sold', soldAt: '2026-11-01' },
  ]));
  execFileSync('node', [join(ROOT, 'scripts/generate-ai-index.mjs')], { cwd: dir, stdio: 'pipe' });
  const feed = readFileSync(join(dir, 'public/catalog.json'), 'utf8');
  assert.ok(feed.includes('for-sale') && !feed.includes('gone'), 'the feed must list only the piece for sale');
  const llms = readFileSync(join(dir, 'public/llms.txt'), 'utf8');
  assert.match(llms, /\/sold\)/);
  assert.ok(readdirSync(join(dir, 'public')).includes('catalog.json'));
});
