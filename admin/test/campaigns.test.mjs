import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignWarnings, msToPanama, panamaToMs, parseCampaign, parseCampaignItems, phaseOf, toExport } from '../src/lib/campaigns.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const codes = (w) => w.map((x) => x.code);

test('Panama time is UTC-5 with no daylight saving, and impossible dates are refused', () => {
  assert.equal(new Date(panamaToMs('2026-11-27T00:00')).toISOString(), '2026-11-27T05:00:00.000Z');
  assert.equal(new Date(panamaToMs('2026-07-01 18:30')).toISOString(), '2026-07-01T23:30:00.000Z');
  assert.equal(msToPanama(panamaToMs('2026-11-30T23:59')), '2026-11-30T23:59');
  assert.equal(msToPanama(null), '');
  for (const bad of ['2026-02-31T00:00', '2026-13-01T00:00', '2026-11-27', 'mañana', '', null, '2026-11-27T25:00']) assert.equal(panamaToMs(bad), null, String(bad));
});

test('creating a campaign: slug and a title are required, the slug is checked, copy is cleaned', () => {
  assert.equal(parseCampaign({}, { creating: true }).err.fields.slug, 'required');
  assert.equal(parseCampaign({ slug: 'black-friday' }, { creating: true }).err.fields.titleEs, 'required');
  for (const slug of ['Black Friday', 'ab', 'x'.repeat(70), '-bf', 'bf-', 'admin', 'api']) {
    assert.ok(parseCampaign({ slug, titleEs: 'x' }, { creating: true }).err, slug);
  }
  const ok = parseCampaign({
    slug: 'Black-Friday-2026', titleEs: '<b>Black Friday</b>', titleEn: 'Black Friday',
    introEs: ['Primer párrafo.', '  ', 'Segundo.'], startsAt: '2026-11-27T00:00', endsAt: '2026-11-30T23:59',
    heroImage: '/images/campaigns/black-friday.jpg', status: 'ready',
  }, { creating: true });
  assert.deepEqual(ok.d, {
    slug: 'black-friday-2026', titleEs: 'Black Friday', titleEn: 'Black Friday', introEs: ['Primer párrafo.', 'Segundo.'],
    startsAt: panamaToMs('2026-11-27T00:00'), endsAt: panamaToMs('2026-11-30T23:59'),
    heroImage: '/images/campaigns/black-friday.jpg', status: 'ready',
  });
});

test('patching: the slug never moves, unknown fields and bad values are rejected, an empty patch is rejected', () => {
  assert.equal(parseCampaign({ slug: 'otro-slug' }).err.fields.slug, 'immutable');
  assert.equal(parseCampaign({ price: 5 }).err.fields.price, 'unknown');
  assert.equal(parseCampaign({ status: 'live' }).err.fields.status, 'invalid');
  assert.equal(parseCampaign({ introEs: 'no es lista' }).err.fields.introEs, 'invalid');
  assert.equal(parseCampaign({ introEs: Array(21).fill('x') }).err.fields.introEs, 'too_many');
  assert.equal(parseCampaign({ heroImage: 'https://evil.example/x.png' }).err.fields.heroImage, 'invalid');
  assert.equal(parseCampaign({ heroImage: '/images/campaigns/../../etc.png' }).err.fields.heroImage, 'invalid');
  assert.equal(parseCampaign({ startsAt: 'pronto' }).err.fields.startsAt, 'invalid');
  assert.equal(parseCampaign({}).err.fields.body, 'empty');
  assert.equal(parseCampaign([]).err.status, 400);
  const p = parseCampaign({ endsAt: null, expectedUpdatedAt: 1700 });
  assert.deepEqual(p.d, { endsAt: null });
  assert.equal(p.expectedUpdatedAt, 1700);
});

test('the piece list: ids, prices, duplicates and unknown fields', () => {
  assert.deepEqual(parseCampaignItems({ items: [{ itemId: 'pt-001', priceUsd: 1500, wasPriceUsd: 1800 }, { itemId: 'pt-002' }, { itemId: 'pj-001', priceUsd: '900' }] }).items, [
    { itemId: 'pt-001', priceUsd: 1500, wasPriceUsd: 1800 }, { itemId: 'pt-002', priceUsd: null, wasPriceUsd: null }, { itemId: 'pj-001', priceUsd: 900, wasPriceUsd: null },
  ]);
  const bad = (items) => parseCampaignItems({ items }).err?.fields;
  assert.deepEqual(bad([{ itemId: 'pt-001' }, { itemId: 'pt-001' }]), { 'items[1]': 'duplicate' });
  assert.deepEqual(bad([{ itemId: 'xx-1' }]), { 'items[0]': 'invalid_item' });
  assert.deepEqual(bad([{ itemId: 'pt-001', priceUsd: -5 }]), { 'items[0]': 'invalid_price' });
  assert.deepEqual(bad([{ itemId: 'pt-001', wasPriceUsd: 'mucho' }]), { 'items[0]': 'invalid_was_price' });
  assert.deepEqual(bad([{ itemId: 'pt-001', discount: 20 }]), { 'items[0]': 'unknown' });
  assert.equal(parseCampaignItems('x').err.fields.items, 'array');
  assert.equal(parseCampaignItems({ items: Array.from({ length: 201 }, (_, i) => ({ itemId: `pt-${String(i + 1).padStart(3, '0')}` })) }).err.fields.items, 'too_many');
});

test('phase: draft and archived have none; a ready campaign is upcoming, live, then ended on its dates', () => {
  const s = panamaToMs('2026-11-27T00:00');
  const e = panamaToMs('2026-11-30T23:59');
  assert.equal(phaseOf({ status: 'draft', startsAt: s, endsAt: e }, s + 1), 'draft');
  assert.equal(phaseOf({ status: 'archived' }, s + 1), 'archived');
  assert.equal(phaseOf({ status: 'ready', startsAt: s, endsAt: e }, s - 1), 'upcoming');
  assert.equal(phaseOf({ status: 'ready', startsAt: s, endsAt: e }, s), 'live');
  assert.equal(phaseOf({ status: 'ready', startsAt: s, endsAt: e }, e - 1), 'live');
  assert.equal(phaseOf({ status: 'ready', startsAt: s, endsAt: e }, e), 'ended');
  assert.equal(phaseOf({ status: 'ready', startsAt: null, endsAt: null }, 5), 'live');
});

test('warnings: the shop\'s own words are linted, and a sale never looks more real than it is', () => {
  const base = { titleEs: 'Black Friday', titleEn: 'Black Friday', introEs: ['Piezas seleccionadas.'], introEn: ['Selected pieces.'], termsEs: ['Hasta agotar existencias.'], termsEn: ['While stocks last.'], heroImage: '/images/campaigns/x.jpg', startsAt: 1, endsAt: 2 };
  assert.deepEqual(codes(campaignWarnings(base, [{ itemId: 'pt-001', priceUsd: 1500, wasPriceUsd: null }], { 'pt-001': { priceUsd: 1800, status: 'Available', onSite: true } })), []);

  const w = campaignWarnings(
    { ...base, titleEn: '', introEs: ['Los mejores precios, garantizamos la calidad.'], termsEs: [], termsEn: [], heroImage: '', endsAt: null },
    [
      { itemId: 'pt-001', priceUsd: 2000, wasPriceUsd: 1800 },
      { itemId: 'pt-002', priceUsd: 1000, wasPriceUsd: null },
      { itemId: 'pt-003', priceUsd: null, wasPriceUsd: null },
      { itemId: 'pt-404', priceUsd: null, wasPriceUsd: null },
    ],
    {
      'pt-001': { priceUsd: 1800, status: 'Available', onSite: true },
      'pt-002': { priceUsd: 900, status: 'Available', onSite: true },
      'pt-003': { priceUsd: 700, status: 'Sold', onSite: false },
    },
  );
  const c = codes(w);
  for (const code of ['missing_half', 'hype', 'guarantee_claim', 'no_window', 'no_hero', 'no_terms', 'price_not_lower', 'was_price_unverified', 'price_above_catalog', 'piece_sold', 'piece_off_site', 'piece_unknown']) {
    assert.ok(c.includes(code), code);
  }
  assert.equal(codes(campaignWarnings({ ...base, endsAt: 0 }, [{ itemId: 'pt-001' }], {})).includes('window_inverted'), true);
  assert.equal(codes(campaignWarnings(base, [])).includes('no_pieces'), true);
});

test('the export record has a stable shape and carries only what was typed', () => {
  const c = { id: 'cmp-001', slug: 'black-friday', titleEs: 'BF', titleEn: 'BF', subtitleEs: '', subtitleEn: '', introEs: [], introEn: [], termsEs: [], termsEn: [], ctaLabelEs: '', ctaLabelEn: '', ctaMessageEs: '', ctaMessageEn: '', heroImage: '', startsAt: undefined, endsAt: 5, status: 'ready' };
  const out = toExport(c, [{ itemId: 'pt-001', priceUsd: 1500, wasPriceUsd: undefined }]);
  assert.deepEqual(Object.keys(out).slice(0, 4), ['id', 'slug', 'titleEs', 'titleEn']);
  assert.equal('status' in out, false);
  assert.deepEqual(out.pieces, [{ id: 'pt-001', priceUsd: 1500, wasPriceUsd: null }]);
  assert.equal(out.startsAt, null);
});

test('migration 0006: unique slugs, valid JSON paragraphs, pieces must exist, cascade on delete, status is constrained', async () => {
  const db = memoryDb();
  await seedWatches(db);
  const ins = (slug, status = 'draft') => db.prepare(
    `INSERT INTO campaigns (id, slug, status, created_at, updated_at, updated_by) VALUES (?, ?, ?, 1, 1, 'test')`,
  ).bind(`cmp-${slug}`, slug, status).run();
  await ins('black-friday');
  await assert.rejects(() => ins('black-friday'), /UNIQUE|constraint/i);
  await assert.rejects(() => ins('x-1', 'live'), /CHECK|constraint/i);
  await assert.rejects(() => db.prepare(`UPDATE campaigns SET intro_es = 'not json' WHERE slug = 'black-friday'`).run(), /CHECK|constraint/i);
  const first = (await db.prepare(`SELECT id FROM items ORDER BY id LIMIT 1`).first()).id;
  await db.prepare(`INSERT INTO campaign_items (campaign_id, item_id, position, price_usd) VALUES ('cmp-black-friday', ?, 1, 1500)`).bind(first).run();
  await assert.rejects(() => db.prepare(`INSERT INTO campaign_items (campaign_id, item_id, position) VALUES ('cmp-black-friday', 'pt-999', 2)`).run(), /FOREIGN KEY|constraint/i);
  await db.prepare(`DELETE FROM campaigns WHERE id = 'cmp-black-friday'`).run();
  assert.equal((await db.prepare(`SELECT COUNT(*) n FROM campaign_items`).first()).n, 0);
});

test('the registration form: flags are real booleans, its words are cleaned, hero images may come from the media bucket', () => {
  const ok = parseCampaign({ formEnabled: true, formAskEmail: false, formHeadingEs: '<i>Regístrese</i>', formThanksEn: 'Thank you.' });
  assert.deepEqual(ok.d, { formEnabled: true, formAskEmail: false, formHeadingEs: 'Regístrese', formThanksEn: 'Thank you.' });
  for (const bad of ['yes', 1, 'true', null]) assert.equal(parseCampaign({ formEnabled: bad }).err.fields.formEnabled, 'invalid', String(bad));
  const media = 'https://media.panamatreasures.com/campaigns/black-friday-2026/hero.webp';
  assert.equal(parseCampaign({ heroImage: media }).d.heroImage, media);
  for (const bad of ['https://evil.example/campaigns/x/hero.webp', 'https://media.panamatreasures.com/other/hero.webp', 'https://media.panamatreasures.com/campaigns/x/hero.svg']) {
    assert.equal(parseCampaign({ heroImage: bad }).err.fields.heroImage, 'invalid', bad);
  }
});

test('a form without a title, a thank-you or one of the languages is warned about; a form that is off is never', () => {
  const base = { id: 'cmp-001', slug: 'bf', titleEs: 'BF', titleEn: 'BF', introEs: [], introEn: [], termsEs: [], termsEn: [], startsAt: 1, endsAt: 2, heroImage: '' };
  assert.ok(!codes(campaignWarnings({ ...base, formEnabled: false }, [])).some((c) => c.startsWith('form_')));
  const on = codes(campaignWarnings({ ...base, formEnabled: true }, []));
  assert.ok(on.includes('form_no_heading') && on.includes('form_no_thanks'));
  const half = codes(campaignWarnings({ ...base, formEnabled: true, formHeadingEs: 'Regístrese', formThanksEs: 'Gracias.', formButtonEs: 'Enviar' }, []));
  assert.ok(half.includes('form_one_language'));
  const both = codes(campaignWarnings({ ...base, formEnabled: true, formHeadingEs: 'a', formHeadingEn: 'a', formThanksEs: 'b', formThanksEn: 'b', formButtonEs: 'c', formButtonEn: 'c' }, []));
  assert.ok(!both.some((c) => c.startsWith('form_')));
});

test('the export carries the form only when it is on', () => {
  const c = { id: 'cmp-001', slug: 'bf', titleEs: 'BF', titleEn: 'BF', introEs: [], introEn: [], termsEs: [], termsEn: [], heroImage: '', formHeadingEs: 'H', formHeadingEn: 'H', formButtonEs: 'B', formButtonEn: 'B', formThanksEs: 'T', formThanksEn: 'T', formAskEmail: 1, formAskMessage: 0 };
  assert.equal(toExport({ ...c, formEnabled: false }, []).form, null);
  assert.deepEqual(toExport({ ...c, formEnabled: true }, []).form, { headingEs: 'H', headingEn: 'H', buttonEs: 'B', buttonEn: 'B', thanksEs: 'T', thanksEn: 'T', askEmail: true, askMessage: false });
});

test('a whole-inventory campaign reads its pieces in chunks: D1 accepts at most 100 bound values per statement', async () => {
  const { getWatchRowsByIds, getJewelRowsByIds } = await import('../src/lib/admin-db.js');
  const seen = [];
  const db = { prepare: (sql) => ({ bind: (...v) => ({ all: async () => { seen.push(v.length); if (v.length > 100) throw new Error('too many SQL variables'); return { results: v.map((id) => ({ id })) }; } }) }) };
  const ids = Array.from({ length: 130 }, (_, i) => `pt-${String(i + 1).padStart(3, '0')}`);
  assert.equal((await getWatchRowsByIds(db, ids)).length, 130);
  assert.equal((await getJewelRowsByIds(db, ids)).length, 130);
  assert.deepEqual(seen.slice(0, 3), [50, 50, 30]);
  assert.deepEqual(await getWatchRowsByIds(db, []), []);
});

test('pieces without a campaign price are flagged with how many, and a fully priced campaign is not', () => {
  const base = { titleEs: 'Black Friday Weekend', titleEn: 'Black Friday Weekend', introEs: ['Texto.'], introEn: ['Text.'], termsEs: ['Hasta agotar existencias.'], termsEn: ['While stocks last.'], heroImage: '/images/campaigns/x.jpg', startsAt: 1, endsAt: 2 };
  const none = campaignWarnings(base, [{ itemId: 'a', priceUsd: null }, { itemId: 'b', priceUsd: 900 }, { itemId: 'c' }], {});
  const w = none.find((x) => x.code === 'pieces_no_price');
  assert.ok(w && /^2 de 3 /.test(w.message));
  assert.equal(campaignWarnings(base, [{ itemId: 'a', priceUsd: 900 }], {}).some((x) => x.code === 'pieces_no_price'), false);
  assert.equal(campaignWarnings(base, [], {}).some((x) => x.code === 'pieces_no_price'), false, 'no pieces: the other warning says so');
});
