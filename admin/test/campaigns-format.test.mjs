import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignPath, paragraphsToText, priceFromText, sameItems, textToParagraphs, whenPanama } from '../public/admin/campaigns-format.js';
import { msToPanama, panamaToMs } from '../public/admin/dates.js';
import { fieldErrors } from '../public/admin/format.js';

test('paragraphs round-trip through one textarea, separated by a blank line', () => {
  assert.equal(paragraphsToText(['Uno.', 'Dos.']), 'Uno.\n\nDos.');
  assert.deepEqual(textToParagraphs('Uno.\n\nDos.\n\n\n  \nTres.  '), ['Uno.', 'Dos.', 'Tres.']);
  assert.deepEqual(textToParagraphs(''), []);
  assert.deepEqual(textToParagraphs(paragraphsToText(['a', 'b'])), ['a', 'b']);
  assert.equal(paragraphsToText(null), '');
});

test('price text: empty means the catalog price, digits are a number, anything else is invalid', () => {
  assert.equal(priceFromText(''), null);
  assert.equal(priceFromText('  '), null);
  assert.equal(priceFromText('1,800'), 1800);
  assert.equal(priceFromText('$2 900'), 2900);
  assert.ok(Number.isNaN(priceFromText('mucho')));
  assert.ok(Number.isNaN(priceFromText('12.5')));
  assert.ok(Number.isNaN(priceFromText('-5')));
});

test('sameItems compares ids and prices in order', () => {
  const a = [{ itemId: 'pt-001', priceUsd: 5, wasPriceUsd: null }, { itemId: 'pt-002', priceUsd: null, wasPriceUsd: null }];
  assert.equal(sameItems(a, a.map((x) => ({ ...x }))), true);
  assert.equal(sameItems(a, [a[1], a[0]]), false);
  assert.equal(sameItems(a, [{ ...a[0], priceUsd: 6 }, a[1]]), false);
  assert.equal(sameItems(a, [{ itemId: 'pt-001', priceUsd: 5 }, { itemId: 'pt-002' }]), true); // undefined reads as null
});

test('dates are shown in Panama time, the form value round-trips, the address is /campaigns/<slug>', () => {
  const ms = panamaToMs('2026-11-27T00:00');
  assert.equal(msToPanama(ms), '2026-11-27T00:00');
  assert.match(whenPanama(ms), /2026/);
  assert.equal(whenPanama(null), 'sin fecha');
  assert.equal(campaignPath('black-friday'), '/campaigns/black-friday');
});

test('field errors for campaigns read in Spanish', () => {
  assert.equal(fieldErrors({ slug: 'taken' }), 'Dirección: Ya existe una campaña con esa dirección');
  assert.equal(fieldErrors({ 'items[1]': 'duplicate' }), 'items[1]: La pieza está repetida');
  assert.equal(fieldErrors({ endsAt: 'invalid' }), 'Cierre: Valor no válido');
});
