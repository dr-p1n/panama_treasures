// Gate for the public side of a campaign: the phase, the consent record and the registration handler, against a real
// SQLite with every migration applied (the same schema D1 has). No Next, no network.
//   A  phase from the dates; B  what a visitor may type; C  storing, repeats, honeypot, closed, missing form;
//   D  the per-minute cap (and that it is atomic); E  failures never leak; F  nothing identifying is stored.
//
//   node --test scripts/test-campaign-page.mjs        # npm run test:campaign-page
import test from 'node:test';
import assert from 'node:assert/strict';
import {
 readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import {
  CONSENT_TEXT, CONSENT_VERSION, RATE_PER_MINUTE, bodyTooLarge, handleRegistration, originalPrice, liveOffer, parseRegistration, percentOff, phaseAt, countdownParts, activePromo, activePromos, fromSearch, campaignContext, priceView,
} from '../src/lib/campaign-logic.ts';

const T = 1_800_000_000_000;

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
  });
  return { prepare: (sql) => stmt(sql), raw };
}
const campaign = (over = {}) => ({ id: 'cmp-001', slug: 'black-friday', startsAt: T - 1000, endsAt: T + 86_400_000, form: { askEmail: false, askMessage: false }, ...over });
const person = (over = {}) => ({ name: 'Ana Pérez', whatsapp: '+507 6123-4567', consent: true, lang: 'es', ...over });
const rows = (db) => db.raw.prepare('SELECT * FROM campaign_registrations ORDER BY id').all().map((r) => ({ ...r }));

test('A2: the struck-through price is the previous price the shop typed, else the catalog price, and only when it is higher', () => {
  assert.equal(originalPrice({ priceUsd: 9600, wasPriceUsd: null, catalogPriceUsd: 12000 }), 12000);
  assert.equal(originalPrice({ priceUsd: 9600, wasPriceUsd: 11000, catalogPriceUsd: 12000 }), 11000);
  assert.equal(originalPrice({ priceUsd: null, wasPriceUsd: 11000, catalogPriceUsd: 12000 }), null); // no campaign price: the catalog price shows alone
  assert.equal(originalPrice({ priceUsd: 12000, wasPriceUsd: null, catalogPriceUsd: 12000 }), null);
  assert.equal(originalPrice({ priceUsd: 13000, wasPriceUsd: null, catalogPriceUsd: 12000 }), null); // never advertises a rise as a discount
  assert.equal(originalPrice({ priceUsd: 9600, wasPriceUsd: 'null', catalogPriceUsd: 12000 }), 12000); // a stray text in the data never hides the original
  assert.equal(percentOff(12000, 9600), 20);
  assert.equal(percentOff(12000, 12000), 0);
});

test('A: the phase comes from the dates; no start is already started, no end never ends', () => {
  const c = { startsAt: 1000, endsAt: 2000 };
  assert.equal(phaseAt(c, 999), 'upcoming');
  assert.equal(phaseAt(c, 1000), 'live');
  assert.equal(phaseAt(c, 1999), 'live');
  assert.equal(phaseAt(c, 2000), 'ended');
  assert.equal(phaseAt({ startsAt: null, endsAt: null }, 5), 'live');
  assert.equal(phaseAt({ startsAt: null, endsAt: 10 }, 11), 'ended');
});

test('B: name and WhatsApp are always needed; numbers are digits as typed; e-mail and message only when the campaign asks', () => {
  const none = { askEmail: false, askMessage: false };
  const both = { askEmail: true, askMessage: true };
  const ok = parseRegistration(person(), none);
  assert.ok(ok.ok);
  assert.equal(ok.value.whatsapp, '50761234567');
  for (const typed of ['50761234567', '(507) 6123 4567', '+507-6123-4567']) assert.equal(parseRegistration(person({ whatsapp: typed }), none).value.whatsapp, '50761234567');
  assert.equal(parseRegistration(person({ whatsapp: '61234567' }), none).value.whatsapp, '61234567', 'a local number is stored as typed, never completed');
  for (const bad of ['1234567', '12345678901234567', 'abc', '', '+50 76a', null, 5]) assert.deepEqual(parseRegistration(person({ whatsapp: bad }), none).fields, { whatsapp: 'invalid' });
  assert.deepEqual(parseRegistration(person({ name: ' A ' }), none).fields, { name: 'invalid' });
  assert.deepEqual(parseRegistration(person({ consent: false }), none).fields, { consent: 'required' });
  assert.deepEqual(parseRegistration(person({ consent: 'true' }), none).fields, { consent: 'required' }, 'only a real true counts');
  // e-mail and message are dropped unless asked for, even if sent
  const extra = parseRegistration(person({ email: 'a@b.com', message: 'hola' }), none).value;
  assert.deepEqual([extra.email, extra.message], ['', '']);
  const asked = parseRegistration(person({ email: 'a@b.com', message: 'hola' }), both).value;
  assert.deepEqual([asked.email, asked.message], ['a@b.com', 'hola']);
  assert.deepEqual(parseRegistration(person({ email: 'nope' }), both).fields, { email: 'invalid' });
  assert.equal(parseRegistration(person({ email: '' }), both).ok, true, 'an optional e-mail may stay empty');
  assert.equal(parseRegistration(person({ message: 'x'.repeat(5000) }), both).value.message.length, 1000);
  assert.equal(parseRegistration(person({ name: 'Ana\u0000 \u0007Pérez' }), none).value.name, 'Ana Pérez', 'control characters are removed');
  assert.equal(parseRegistration(person({ lang: 'fr' }), none).value.lang, 'es');
  assert.equal(parseRegistration('x', none).ok, false);
  assert.equal(parseRegistration(null, none).ok, false);
  assert.equal(parseRegistration([], none).ok, false);
});

test('C: a registration is stored with its consent version; a repeat, a bot and a closed campaign are handled quietly', async () => {
  const db = newDb();
  const r = await handleRegistration({ campaign: campaign(), body: person(), db, now: T });
  assert.deepEqual(r, { status: 200, body: { ok: true } });
  assert.deepEqual(rows(db).map((x) => ({ name: x.name, whatsapp: x.whatsapp, lang: x.lang, consent_at: x.consent_at, consent_version: x.consent_version, status: x.status, created_at: x.created_at })),
    [{ name: 'Ana Pérez', whatsapp: '50761234567', lang: 'es', consent_at: T, consent_version: CONSENT_VERSION, status: 'new', created_at: T }]);

  // the same number again: success to the visitor, still one row
  assert.deepEqual((await handleRegistration({ campaign: campaign(), body: person({ name: 'Otra Persona', whatsapp: '507-6123-4567' }), db, now: T + 5 })).body, { ok: true });
  assert.equal(rows(db).length, 1);
  assert.equal(rows(db)[0].name, 'Ana Pérez', 'a repeat never overwrites');

  // the same number on another campaign is a different registration
  await handleRegistration({ campaign: campaign({ id: 'cmp-002', slug: 'otra' }), body: person(), db, now: T });
  assert.equal(rows(db).length, 2);

  // the honeypot: looks like success, stores nothing
  const bot = await handleRegistration({ campaign: campaign(), body: person({ whatsapp: '50769990000', website: 'http://spam.example' }), db, now: T });
  assert.deepEqual(bot, { status: 200, body: { ok: true } });
  assert.equal(rows(db).length, 2);

  // bad input names the fields, never the values
  const bad = await handleRegistration({ campaign: campaign(), body: person({ whatsapp: '1' }), db, now: T });
  assert.deepEqual(bad, { status: 400, body: { ok: false, error: 'invalid', fields: { whatsapp: 'invalid' } } });

  // after the end date, and for a campaign that has no form
  assert.equal((await handleRegistration({ campaign: campaign({ endsAt: T }), body: person({ whatsapp: '50760001111' }), db, now: T })).status, 410);
  assert.equal((await handleRegistration({ campaign: campaign({ form: null }), body: person({ whatsapp: '50760001111' }), db, now: T })).status, 404);
  assert.equal((await handleRegistration({ campaign: undefined, body: person(), db, now: T })).status, 404);
  assert.equal(rows(db).length, 2);
  // before the start it still takes registrations: early access is the point
  assert.equal((await handleRegistration({ campaign: campaign({ startsAt: T + 1000 }), body: person({ whatsapp: '50760002222' }), db, now: T })).status, 200);
});

test('D: the cap is per campaign and per minute, part of the insert, and a repeat inside a full minute is still a quiet success', async () => {
  const db = newDb();
  const go = (n, now) => handleRegistration({ campaign: campaign(), body: person({ name: `Persona ${n}`, whatsapp: `5076${String(1000000 + n)}` }), db, now });
  for (let i = 0; i < RATE_PER_MINUTE; i++) assert.equal((await go(i, T + i)).status, 200, `registration ${i}`);
  const over = await go(99, T + 30_000);
  assert.deepEqual(over, { status: 429, body: { ok: false, error: 'rate_limited' } });
  assert.equal(rows(db).length, RATE_PER_MINUTE);
  assert.equal((await go(3, T + 30_000)).status, 200, 'someone already registered is not told the form is full');
  // another campaign has its own minute
  assert.equal((await handleRegistration({ campaign: campaign({ id: 'cmp-002' }), body: person({ whatsapp: '50768887777' }), db, now: T + 30_000 })).status, 200);
  // a minute later the same visitor gets in
  assert.equal((await go(99, T + RATE_PER_MINUTE + 61_000)).status, 200);
  assert.equal(rows(db).filter((r) => r.campaign_id === 'cmp-001').length, RATE_PER_MINUTE + 1);
});

test('E: no database or a failing one is a 503 with no detail, and an unfinished body is refused before anything is read', async () => {
  const noDb = await handleRegistration({ campaign: campaign(), body: person(), db: undefined, now: T });
  assert.deepEqual(noDb, { status: 503, body: { ok: false, error: 'unavailable' } });
  const broken = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('D1_ERROR: no such table: secret_name'); }, first: async () => null }) }) };
  const r = await handleRegistration({ campaign: campaign(), body: person(), db: broken, now: T });
  assert.deepEqual(r, { status: 503, body: { ok: false, error: 'unavailable' } });
  assert.ok(!JSON.stringify(r).includes('secret_name'));
  assert.equal(bodyTooLarge('x'.repeat(8 * 1024)), false);
  assert.equal(bodyTooLarge('x'.repeat(8 * 1024 + 1)), true);
});

test('F: the table has no column for an IP address, a browser or a location; the consent text is fixed and in both languages', () => {
  const db = newDb();
  const cols = db.raw.prepare(`PRAGMA table_info(campaign_registrations)`).all().map((c) => c.name);
  assert.deepEqual(cols, ['id', 'campaign_id', 'name', 'whatsapp', 'email', 'message', 'lang', 'consent_at', 'consent_version', 'status', 'created_at', 'handled_by', 'handled_at']);
  for (const lang of ['es', 'en']) {
    assert.ok(CONSENT_TEXT[lang].length > 80);
    assert.match(CONSENT_TEXT[lang], /81/);
    assert.match(CONSENT_TEXT[lang], /ARCO/);
  }
  assert.equal(CONSENT_VERSION, 'v2');
  for (const lang of ['es', 'en']) assert.match(CONSENT_TEXT[lang], /promo/i, 'the consent covers upcoming promotions');
});

test('G: the page prerenders a placeholder when there is no campaign (the Pages build fails without it), and the placeholder can never be a real slug', () => {
  const page = readFileSync(join(REPO, 'src', 'app', 'campaigns', '[slug]', 'page.tsx'), 'utf8');
  assert.match(page, /NO_CAMPAIGN\s*=\s*'__none__'/);
  assert.match(page, /campaigns\.length\s*\?[\s\S]*:\s*\[\{ slug: NO_CAMPAIGN \}\]/);
  assert.doesNotMatch(page, /runtime\s*=\s*'edge'/, 'an edge page would not be prerendered, and would lose its per-route CSP hashes');
  // the admin's slug rule (admin/src/lib/campaigns.js) starts with a letter or digit, so "__none__" is never a campaign
  assert.equal(/^[a-z0-9][a-z0-9-]{2,60}$/.test('__none__'), false);
});

test('A3: countdownParts splits the time left, never goes negative, and is done at zero', () => {
  const start = Date.UTC(2026, 10, 27, 5, 0, 0); // Fri 2026-11-27 00:00 Panama (UTC-5)
  const end = start + 96 * 3600 * 1000 - 1000;   // Mon 2026-11-30 23:59:59 Panama
  assert.deepEqual(countdownParts(start, start - (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000), { days: 2, hours: 3, minutes: 4, seconds: 5, done: false });
  assert.deepEqual(countdownParts(end, start), { days: 3, hours: 23, minutes: 59, seconds: 59, done: false });
  assert.deepEqual(countdownParts(start, start), { days: 0, hours: 0, minutes: 0, seconds: 0, done: true });
  assert.equal(countdownParts(start, start + 5000).done, true);
  assert.equal(countdownParts(start, start + 5000).seconds, 0);
});

test('H: the site promotes the live campaign, else the next upcoming one, and never an ended one', () => {
  const c = (slug, startsAt, endsAt) => ({ slug, titleEs: slug, titleEn: slug, subtitleEs: '', subtitleEn: '', heroImage: '', startsAt, endsAt });
  const H = 3600000, now = Date.UTC(2026, 10, 26, 18, 0, 0);
  assert.equal(activePromo([], now), null);
  assert.equal(activePromo([c('old', now - 9 * H, now - H)], now), null);
  const up = activePromo([c('later', now + 30 * H, now + 90 * H), c('soon', now + 6 * H, now + 100 * H)], now);
  assert.deepEqual([up.slug, up.phase, up.target], ['soon', 'upcoming', now + 6 * H]);
  const live = activePromo([c('soon', now + 6 * H, now + 100 * H), c('b', now - H, now + 20 * H), c('a', now - H, now + 10 * H)], now);
  assert.deepEqual([live.slug, live.phase, live.target], ['a', 'live', now + 10 * H]);
  assert.equal(activePromo([c('open', now - H, null)], now).target, null);
});

test('H: the bar and the countdown block list every campaign that is on or about to start: live first, then upcoming, none ended', () => {
  const c = (slug, startsAt, endsAt) => ({ slug, titleEs: slug, titleEn: slug, subtitleEs: '', subtitleEn: '', heroImage: '', startsAt, endsAt });
  const H = 3600000, now = Date.UTC(2026, 10, 26, 18, 0, 0);
  assert.deepEqual(activePromos([], now), []);
  assert.deepEqual(activePromos([c('old', now - 9 * H, now - H)], now), []);
  const all = activePromos([c('later', now + 30 * H, now + 90 * H), c('old', now - 9 * H, now - H), c('b', now - H, now + 20 * H), c('soon', now + 6 * H, now + 100 * H), c('a', now - H, now + 10 * H)], now);
  assert.deepEqual(all.map((p) => [p.slug, p.phase]), [['a', 'live'], ['b', 'live'], ['soon', 'upcoming'], ['later', 'upcoming']]);
  assert.deepEqual(all.map((p) => p.target), [now + 10 * H, now + 20 * H, now + 6 * H, now + 30 * H]);
});

test('H: a visitor arriving from a search engine skips the entry screen; others and bad values do not', () => {
  for (const r of ['https://www.google.com/', 'https://google.com.pa/search?q=x', 'https://www.bing.com/', 'https://duckduckgo.com/']) assert.equal(fromSearch(r), true, r);
  for (const r of ['', 'not a url', 'https://instagram.com/', 'https://l.facebook.com/', 'https://notgoogle.example/', 'https://panamatreasures.com/']) assert.equal(fromSearch(r), false, r);
});

test('I: the black-friday slug carries its own context (discounts on every piece, "Precio Black Friday"); other slugs get none', () => {
  const c = campaignContext('black-friday');
  assert.equal(c.kickerEs, '');
  assert.equal(c.subtitleEs, 'Descuentos en todo el catálogo');
  assert.equal(c.subtitleEn, 'Discounts across the entire catalog');
  assert.equal(c.priceLabelEs, 'Precio Black Friday');
  assert.equal(c.priceLabelEn, 'Black Friday price');
  for (const slug of ['calibre-96', 'dia-de-la-madre', '', '__none__']) assert.equal(campaignContext(slug), null, slug);
});

test('J: a piece without a campaign price shows no price while the campaign is upcoming or live; the catalog price only after it ends', () => {
  assert.equal(priceView(null, 1000), 'none');
  assert.equal(priceView('live', 800), 'campaign');
  assert.equal(priceView('upcoming', 800), 'from');
  assert.equal(priceView('live', null), 'soon');
  assert.equal(priceView('upcoming', null), 'soon');
  assert.equal(priceView('ended', null), 'catalog');
  assert.equal(priceView('ended', 800), 'catalog');
});

test('liveOffer: the catalog pages show the campaign price only while a campaign is live and lists the piece lower', () => {
  const c = { slug: 'black-friday', startsAt: 1000, endsAt: 2000, pieces: [{ id: 'pt-1', priceUsd: 900, wasPriceUsd: null }, { id: 'pt-2', priceUsd: null, wasPriceUsd: null }, { id: 'pt-3', priceUsd: 1500, wasPriceUsd: null }, { id: 'pt-4', priceUsd: 800, wasPriceUsd: 'null' }] };
  assert.deepEqual(liveOffer([c], 1500, 'pt-1', 1200), { priceUsd: 900, originalUsd: 1200, slug: 'black-friday' });
  assert.equal(liveOffer([c], 999, 'pt-1', 1200), null);   // before the start
  assert.equal(liveOffer([c], 2000, 'pt-1', 1200), null);  // after the end
  assert.equal(liveOffer([c], 1500, 'pt-2', 1200), null);  // listed without a campaign price
  assert.equal(liveOffer([c], 1500, 'pt-3', 1200), null);  // never advertises a rise as a discount
  assert.equal(liveOffer([c], 1500, 'pt-9', 1200), null);  // not in the campaign
  assert.equal(liveOffer([c], 1500, 'pt-4', 1000)?.originalUsd, 1000); // a stray text in the data falls back to the catalog price
});
