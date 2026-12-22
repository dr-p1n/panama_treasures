import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignPath, longWhenPanama, paragraphsToText, priceFromText, sameItems, textToParagraphs, whenPanama } from '../public/admin/campaigns-format.js';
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

test('dates read day first, in Spanish, never month/day/year', () => {
  const ms = panamaToMs('2026-11-27T00:00');
  assert.match(whenPanama(ms), /^27 nov/i);
  assert.doesNotMatch(whenPanama(ms), /11\/27/);
  const long = longWhenPanama(ms);
  assert.match(long, /viernes/i);
  assert.match(long, /27 de noviembre de 2026/);
  assert.match(long, /00:00/);
  assert.match(long, /hora de Panamá/);
  assert.equal(longWhenPanama(null), 'Sin fecha');
});

import { nextStep, publishBlocker, STEP_LABELS } from '../public/admin/campaigns-format.js';
test('nextStep: a draft is told the one thing it lacks, in order: pieces, dates, then "Lista"', () => {
  assert.deepEqual(STEP_LABELS, ['Borrador', 'Lista', 'En vivo']);
  assert.match(nextStep({ startsAt: null, endsAt: null }, 0, 'draft').text, /añada las piezas/);
  assert.match(nextStep({ startsAt: null, endsAt: 5 }, 3, 'draft').text, /fecha de inicio y de cierre/);
  assert.match(nextStep({ startsAt: 1, endsAt: 5 }, 3, 'draft').text, /«Publicar campaña»/);
  assert.equal(nextStep({ startsAt: 1, endsAt: 5 }, 3, 'draft').current, 0);
});
test('nextStep: ready and upcoming point at Publicar, live is step 3, ended and archived have nothing left', () => {
  assert.deepEqual([nextStep({}, 1, 'upcoming').current, nextStep({}, 1, 'upcoming').done], [1, false]);
  assert.match(nextStep({}, 1, 'upcoming').text, /Revisar y publicar/);
  assert.deepEqual([nextStep({}, 1, 'live').current, nextStep({}, 1, 'live').done], [2, false]);
  assert.equal(nextStep({}, 1, 'ended').done, true);
  assert.deepEqual([nextStep({}, 1, 'archived').current, nextStep({}, 1, 'archived').done], [-1, true]);
});

test('publishBlocker: pieces, both dates, in order and not over', () => {
  const now = 1_000;
  assert.match(publishBlocker({ startsAt: 1, endsAt: 2_000 }, 0, now), /piezas/);
  assert.match(publishBlocker({ startsAt: null, endsAt: 2_000 }, 1, now), /fecha de inicio/);
  assert.match(publishBlocker({ startsAt: 3_000, endsAt: 2_000 }, 1, now), /posterior/);
  assert.match(publishBlocker({ startsAt: 1, endsAt: 500 }, 1, now), /ya pasó/);
  assert.equal(publishBlocker({ startsAt: 1, endsAt: 2_000 }, 1, now), null);
});
