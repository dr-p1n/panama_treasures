#!/usr/bin/env node
// Refresh src/data/google-reviews.json from the Google Places API (New).
//
//   GOOGLE_PLACES_API_KEY=... GOOGLE_PLACE_ID=... node scripts/fetch-google-reviews.mjs
//   GOOGLE_PLACES_API_KEY=... node scripts/fetch-google-reviews.mjs --find "Panama Treasures Panama City"
//   node scripts/fetch-google-reviews.mjs --selftest
//
// The Place ID may also live in scripts/_google-place.json ({"placeId": "..."}).
//
// Places returns at most five reviews, chosen by Google's relevance, not by date.
// We keep the written 5-star ones, sort those by publish time and show the newest
// three, so "newest" means newest of Google's five. For a complete, date-ordered
// feed use the Business Profile API instead (needs the owner's OAuth).
//
// Fail loud, never blank: any API error, or a response without a usable
// rating/count, exits non-zero and leaves the committed file untouched.
// Display only; never turn this into Review/AggregateRating markup.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/data/google-reviews.json');
const PLACE_CFG = path.join(ROOT, 'scripts/_google-place.json');
const SHOWN = 3;
const API = 'https://places.googleapis.com/v1';

/** Pure: turn the en + es Place Details responses into the file's shape. */
export function buildData(en, es, now = new Date()) {
  const rating = Number(en.rating);
  const reviewCount = Number(en.userRatingCount);
  if (!(rating >= 1 && rating <= 5) || !Number.isInteger(reviewCount) || reviewCount < 1) {
    throw new Error(`Unusable rating/count: rating=${en.rating} userRatingCount=${en.userRatingCount}`);
  }

  const esByName = new Map((es.reviews ?? []).map((r) => [r.name, r]));
  const written = (en.reviews ?? [])
    .filter((r) => r.rating === 5 && (r.text?.text ?? r.originalText?.text ?? '').trim())
    .sort((a, b) => Date.parse(b.publishTime ?? 0) - Date.parse(a.publishTime ?? 0))
    .slice(0, SHOWN);

  const reviews = written.map((r) => {
    const original = r.originalText?.languageCode ?? r.text?.languageCode ?? 'en';
    const lang = original.split('-')[0];
    const pick = (resp, target) => {
      // Use the reviewer's own words when they wrote in the target language;
      // otherwise Google's translation requested in that language.
      if (lang === target) return (r.originalText ?? r.text).text.trim();
      return (resp?.text?.text ?? '').trim();
    };
    const esReview = esByName.get(r.name);
    const out = {
      name: r.authorAttribution?.displayName?.trim() || 'Google user',
      stars: 5,
      originalLanguage: lang,
      es: pick(esReview, 'es'),
      en: pick(r, 'en'),
      publishTime: r.publishTime ?? null,
    };
    if (!out.es) out.es = out.en;
    if (!out.en) out.en = out.es;
    return out;
  });

  return {
    source: 'places-api',
    fetchedAt: now.toISOString().slice(0, 10),
    rating,
    reviewCount,
    reviews,
  };
}

async function api(url, key, mask, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': mask, 'Content-Type': 'application/json' },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Places API ${res.status}: ${body.slice(0, 500)}`);
  return JSON.parse(body);
}

function selftest() {
  const mk = (name, rating, publishTime, lang, text, trText) => ({
    name,
    rating,
    publishTime,
    authorAttribution: { displayName: `Author ${name}` },
    originalText: { text, languageCode: lang },
    text: { text: trText ?? text, languageCode: trText ? 'en' : lang },
  });
  const en = {
    rating: 4.4,
    userRatingCount: 28,
    reviews: [
      mk('a', 5, '2026-11-01T00:00:00Z', 'es', 'Muy bien', 'Very good'),
      mk('b', 4, '2026-11-05T00:00:00Z', 'en', 'Fine'),
      mk('c', 5, '2026-10-01T00:00:00Z', 'en', 'Great shop'),
      { ...mk('d', 5, '2026-11-09T00:00:00Z', 'en', ''), text: { text: '' }, originalText: { text: '' } },
      mk('e', 5, '2026-09-01T00:00:00Z', 'en', 'Lovely'),
      mk('f', 5, '2026-08-01T00:00:00Z', 'en', 'Old one'),
    ],
  };
  const es = {
    reviews: [
      mk('a', 5, '2026-11-01T00:00:00Z', 'es', 'Muy bien'),
      mk('c', 5, '2026-10-01T00:00:00Z', 'en', 'Great shop', 'Gran tienda'),
      mk('e', 5, '2026-09-01T00:00:00Z', 'en', 'Lovely', 'Encantadora'),
    ],
  };
  const out = buildData(en, es, new Date('2026-11-11T12:00:00Z'));
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
  eq(out.reviews.map((r) => r.name.slice(-1)), ['a', 'c', 'e'], 'newest 3 written 5-star, 4-star/empty dropped');
  eq([out.reviews[0].es, out.reviews[0].en, out.reviews[0].originalLanguage], ['Muy bien', 'Very good', 'es'], 'es original');
  eq([out.reviews[1].es, out.reviews[1].en], ['Gran tienda', 'Great shop'], 'en original, es translated');
  eq([out.rating, out.reviewCount, out.fetchedAt], [4.4, 28, '2026-11-11'], 'summary');
  let threw = false;
  try { buildData({ rating: 4.4 }, {}); } catch { threw = true; }
  if (!threw) throw new Error('missing userRatingCount should throw');
  console.log('selftest ok');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) return selftest();

  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error('GOOGLE_PLACES_API_KEY is not set');

  const q = args.indexOf('--find');
  if (q !== -1) {
    const found = await api(`${API}/places:searchText`, key, 'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount', {
      method: 'POST',
      body: JSON.stringify({ textQuery: args[q + 1] }),
    });
    for (const p of found.places ?? []) {
      console.log(`${p.id}\t${p.displayName?.text}\t${p.formattedAddress}\t${p.rating} (${p.userRatingCount})`);
    }
    return;
  }

  const placeId =
    process.env.GOOGLE_PLACE_ID ||
    (existsSync(PLACE_CFG) ? JSON.parse(readFileSync(PLACE_CFG, 'utf8')).placeId : '');
  if (!placeId) throw new Error('No Place ID: set GOOGLE_PLACE_ID or scripts/_google-place.json. Find it with --find "<business name>".');

  const mask = 'rating,userRatingCount,reviews';
  const get = (lang) => api(`${API}/places/${encodeURIComponent(placeId)}?languageCode=${lang}`, key, mask);
  const [en, es] = await Promise.all([get('en'), get('es')]);

  const next = buildData(en, es);
  const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  // Places can return reviews with nothing usable; keep the last good set
  // rather than showing an empty footer.
  if (next.reviews.length === 0 && prev?.reviews?.length) {
    console.warn('No written 5-star reviews in the response; keeping the previous reviews.');
    next.reviews = prev.reviews;
  }
  const strip = (d) => JSON.stringify({ ...d, fetchedAt: undefined, source: undefined });
  if (prev && strip(prev) === strip(next)) {
    console.log('No change.');
    return;
  }
  writeFileSync(OUT, JSON.stringify(next, null, 2) + '\n');
  console.log(`Wrote ${OUT}: ${next.rating} from ${next.reviewCount}, ${next.reviews.length} reviews.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
