import test from 'node:test';
import assert from 'node:assert/strict';
import { itemNo, formatMoney, onSiteBadge, warningText, filterItems, eventLine, publishBanner, itemTitle, reasonLabel, fieldErrors, soldLast } from '../public/admin/format.js';

const items = [
  { id: 'a', status: 'Available', brand: 'Rolex', model: 'Datejust', reference: '116200', slug: 'rolex-datejust-116200', onSite: { state: 'live' } },
  { id: 'b', status: 'Sold', brand: 'Cartier', model: 'Tank Solo', reference: '3765', slug: 'cartier-tank-3765', onSite: { state: 'live' } },
  { id: 'c', status: 'Available', brand: 'Citizen', model: '5', reference: 'SNK', slug: 'citizen-5-snk', onSite: { state: 'off', reasons: ['excluded_brand'] } },
];

test('money is whole dollars', () => {
  assert.equal(formatMoney(9000), '$9,000');
  assert.equal(formatMoney('1800'), '$1,800');
  assert.equal(formatMoney(null), '$0');
});

test('badges are Spanish and name every reason', () => {
  assert.deepEqual(onSiteBadge({ state: 'live' }), { tone: 'ok', text: 'En el sitio' });
  assert.equal(onSiteBadge({ state: 'pending' }).text, 'Cambios sin publicar');
  assert.equal(onSiteBadge({ state: 'pending', isNew: true }).text, 'Nueva, sin publicar');
  assert.equal(onSiteBadge({ state: 'unknown' }).tone, 'muted');
  assert.equal(onSiteBadge(undefined).text, 'Sin verificar');
  const off = onSiteBadge({ state: 'off', reasons: ['no_photo', 'price_out_of_range'] });
  assert.equal(off.tone, 'off');
  assert.match(off.text, /No está en el sitio: sin foto, precio menor a \$50/);
  assert.equal(reasonLabel('mystery'), 'mystery'); // unknown codes pass through rather than vanish
});

test('warnings and banner copy', () => {
  assert.match(warningText('off_site:price_out_of_range'), /no saldrá en el sitio: precio menor a \$50/);
  assert.equal(publishBanner(null), null);
  assert.equal(publishBanner({ unpublished: true }).tone, 'warn');
  assert.match(publishBanner({ unpublished: true }).text, /cambios sin publicar/);
  assert.match(publishBanner({ unpublished: false, lastPublishedAt: 1_700_000_000_000 }).text, /al día/);
  assert.match(publishBanner({ unpublished: false, lastPublishedAt: null }).text, /ninguna publicación/);
});

test('filter: words match brand, model, reference and slug; status and off-site chips', () => {
  assert.deepEqual(filterItems(items, { q: 'rolex 116' }).map((i) => i.id), ['a']);
  assert.deepEqual(filterItems(items, { q: 'TANK' }).map((i) => i.id), ['b']);
  assert.deepEqual(filterItems(items, { q: 'snk' }).map((i) => i.id), ['c']);
  assert.deepEqual(filterItems(items, { status: 'Sold' }).map((i) => i.id), ['b']);
  assert.deepEqual(filterItems(items, { status: 'Available' }).map((i) => i.id), ['a', 'c']);
  assert.deepEqual(filterItems(items, { status: 'off' }).map((i) => i.id), ['c']);
  assert.deepEqual(filterItems(items, { q: '  ', status: 'all' }).length, 3);
  assert.deepEqual(filterItems(items, { q: 'nothing' }), []);
});

test('filter: "Sin foto de atrás" lists the pieces not sold yet that have no back photo; a piece with one, or a sold piece, is left out', () => {
  const rows = [
    { id: 'a', status: 'Available', photoBack: null }, { id: 'b', status: 'Reserved', photoBack: undefined },
    { id: 'c', status: 'Available', photoBack: { key: 'k' } }, { id: 'd', status: 'Sold', photoBack: null },
  ];
  assert.deepEqual(filterItems(rows, { status: 'noback' }).map((i) => i.id), ['a', 'b']);
  assert.deepEqual(filterItems(rows, { status: 'noback', q: 'a' }).map((i) => i.id), ['a']);
});

test('sold pieces go to the end; the order inside each half is kept and none is dropped', () => {
  const rows = [['a', 'Sold'], ['b', 'Available'], ['c', 'Sold'], ['d', 'Reserved'], ['e', 'Available']].map(([id, status]) => ({ id, status }));
  assert.deepEqual(soldLast(rows).map((r) => r.id), ['b', 'd', 'e', 'a', 'c']);
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b', 'c', 'd', 'e']); // the list it was given is not reordered
  assert.deepEqual(soldLast([]), []);
});

test('history lines are Spanish, show who and what changed, and use Panama time', () => {
  const at = Date.UTC(2026, 10, 12, 19, 3); // 14:03 in Panama (UTC-5)
  const line = eventLine({ field: 'price_usd', old: '9000', new: '8500', actor: 'ventas@x.com', at });
  assert.match(line, /14:03/);
  assert.match(line, /ventas@x\.com · Precio: \$9,000 → \$8,500$/);
  assert.match(eventLine({ field: 'status', old: 'Available', new: 'Sold', actor: 'a@b.c', at }), /Estado: Disponible → Vendido/);
  assert.match(eventLine({ field: 'has_box', old: '0', new: '1', actor: 'a@b.c', at }), /Caja: No → Sí/);
  assert.match(eventLine({ field: 'created', old: null, new: 'slug', actor: 'seed', at }), /Alta del registro/);
  assert.equal(itemTitle({ brand: 'Rolex', model: 'Datejust', reference: '' }), 'Rolex Datejust');
});

test('field errors name the field in Spanish, never the code identifier', () => {
  assert.equal(fieldErrors({ priceUsd: 'invalid', model: 'required' }), 'Precio: Valor no válido · Modelo: Obligatorio');
  assert.equal(fieldErrors({ hasBox: 'forbidden' }), 'Caja: Su rol no puede cambiar este campo');
  assert.equal(fieldErrors({ zzz: 'weird' }), 'zzz: weird');
  assert.equal(fieldErrors(undefined), '');
});

import { contentFieldLabel, contentPairs, structureLine, contentEventLine } from '../public/admin/format.js';

test('content pairs follow the record order and separate copy from structure', () => {
  const data = { tab: 'educational', slug: 's', titleEs: 'T', titleEn: 'T2', bodyEs: ['a'], bodyEn: ['b'], tag: 'Guides', date: '2026-01-01' };
  assert.deepEqual(contentPairs(data).map((p) => [p.base, p.paragraphs]), [['title', false], ['body', true]]);
  assert.equal(structureLine(data), 'tab: educational · slug: s · tag: Guides · date: 2026-01-01');
  assert.deepEqual(contentPairs(undefined), []);
  assert.equal(contentFieldLabel('answer'), 'Respuesta');
  assert.equal(contentFieldLabel('mystery'), 'mystery');
});

test('content history lines name the field, the language and a shortened before/after', () => {
  const at = Date.UTC(2026, 10, 12, 19, 3);
  const line = contentEventLine({ field: 'answerEn', old: 'Monday', new: 'x'.repeat(100), actor: 'ed@x.com', at });
  assert.match(line, /ed@x\.com · Respuesta \(EN\): «Monday» → «x{60}…»$/);
  // A long text edited near the end shows the stretch around the change, not the shared beginning.
  const base = 'Every piece is carefully selected and verified before being listed. ';
  const edited = contentEventLine({ field: 'descEn', old: `${base}We guarantee the quality of each item.`, new: `${base}We check the quality of each item.`, actor: 'a@b.c', at });
  assert.match(edited, /«…[^»]*We guarantee[^»]*» → «…[^»]*We check[^»]*»/);
  assert.match(contentEventLine({ field: 'bodyEs', old: ['a', 'b'], new: ['a'], actor: 'a@b.c', at }), /Texto del artículo \(ES\): «a ¶ b» → «a»/);
});

test('our own inventory number is the piece id, upper-cased, and is searchable', () => {
  assert.equal(itemNo({ id: 'pt-001' }), 'PT-001');
  assert.equal(itemNo({}), '');
  const rows = [{ id: 'pt-001', brand: 'Bvlgari', model: 'diagono', reference: '1170902', slug: 'bvlgari-diagono-1170902' }, { id: 'pt-002', brand: 'Cartier', model: 'santos', reference: '1170902', slug: 'cartier-santos-1170902' }];
  assert.deepEqual(filterItems(rows, { q: 'PT-002' }).map((i) => i.id), ['pt-002']);
  assert.equal(filterItems(rows, { q: '1170902' }).length, 2); // a shared reference no longer identifies a piece; the number does
});

test('rowProblem: why an import row was left out, in the shop\'s words', async () => {
  const { rowProblem, approvalFailure } = await import('../public/admin/format.js');
  assert.match(rowProblem({ code: 'exists' }), /Ya está en el catálogo/);
  assert.match(rowProblem({ code: 'pending_exists' }), /esperando aprobación/);
  assert.match(rowProblem({ code: 'duplicate_in_file' }), /Repetida en el archivo/);
  assert.equal(rowProblem({ code: 'invalid', fields: { model: 'required', priceUsd: 'invalid' } }), 'Modelo: Obligatorio · Precio: Valor no válido');
  assert.match(rowProblem({ code: 'whatever' }), /No se pudo leer esta fila/);
  assert.match(approvalFailure('slug_taken'), /ya existe una pieza igual/);
  assert.match(approvalFailure('not_pending'), /ya no estaba pendiente/);
});
