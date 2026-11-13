import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, onSiteBadge, warningText, filterItems, eventLine, publishBanner, itemTitle, reasonLabel, fieldErrors } from '../public/admin/format.js';

const items = [
  { id: 'a', status: 'Available', brand: 'Rolex', model: 'Datejust', reference: '116200', slug: 'rolex-datejust-116200', onSite: { state: 'live' } },
  { id: 'b', status: 'Sold', brand: 'Cartier', model: 'Tank Solo', reference: '3765', slug: 'cartier-tank-3765', onSite: { state: 'live' } },
  { id: 'c', status: 'Available', brand: 'Seiko', model: '5', reference: 'SNK', slug: 'seiko-5-snk', onSite: { state: 'off', reasons: ['excluded_brand'] } },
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
  assert.match(off.text, /No está en el sitio: sin foto, precio fuera de rango/);
  assert.equal(reasonLabel('mystery'), 'mystery'); // unknown codes pass through rather than vanish
});

test('warnings and banner copy', () => {
  assert.match(warningText('off_site:price_out_of_range'), /no saldrá en el sitio: precio fuera de rango/);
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
