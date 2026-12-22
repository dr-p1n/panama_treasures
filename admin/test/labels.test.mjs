// Labels: the QR they carry, the link it opens, and which pieces the list shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { filterLabels, labelOf, pieceFromQuery, pieceUrl, tabOfPiece } from '../public/admin/labels-format.js';
import { qrPath } from '../public/admin/qr.js';
import { locationFacet } from '../public/admin/facet-format.js';
import { importPlan, TEMPLATE_CSV, parseCsv } from '../public/admin/import-parse.js';

test("the panel's QR encoder draws exactly what the site's does", async () => {
  const ts = readFileSync(new URL('../../src/lib/qr.ts', import.meta.url), 'utf8');
  const site = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(ts))}`);
  for (const id of ['pt-001', 'pj-012', 'pg-100', 'pc-1234']) {
    const url = pieceUrl('https://admin.panamatreasures.com', id);
    assert.deepEqual(qrPath(url), site.qrPath(url), id);
  }
});

test('the link of a label opens its piece in the right inventory; anything else is ignored', () => {
  assert.equal(pieceUrl('https://admin.panamatreasures.com', 'pc-012'), 'https://admin.panamatreasures.com/admin/?p=pc-012');
  assert.equal(pieceFromQuery('?p=PT-001'), 'pt-001');
  for (const bad of ['', '?p=', '?p=pt-1', '?p=xx-001', '?p=pt-001"><b>', '?c=DS-AAAA']) assert.equal(pieceFromQuery(bad), '', bad);
  assert.deepEqual(['pt-001', 'pj-001', 'pg-001', 'pc-001', ''].map(tabOfPiece), ['inventory', 'jewelry', 'jewelry', 'collectibles', '']);
});

test('one list for the three inventories: search, inventory, place; sold pieces only when asked', () => {
  const rows = [
    labelOf('watch', { id: 'pt-001', brand: 'Omega', model: 'Seamaster', reference: '', status: 'Available', shopCode: 'A-1', locationId: 2 }),
    labelOf('jewel', { id: 'pj-001', titleEs: 'Anillo', status: 'Sold', shopCode: '', locationId: null }),
    labelOf('collectible', { id: 'pc-001', titleEs: 'Balboa', denomination: '', status: 'Reserved', shopCode: 'M-7', locationId: null }),
  ];
  const ids = (q) => filterLabels(rows, q).map((r) => r.id);
  assert.deepEqual(ids({}), ['pt-001', 'pc-001']);
  assert.deepEqual(ids({ sold: true }), ['pt-001', 'pj-001', 'pc-001']);
  assert.deepEqual(ids({ q: 'a-1' }), ['pt-001']);
  assert.deepEqual(ids({ q: 'balboa' }), ['pc-001']);
  assert.deepEqual(ids({ kind: 'watch' }), ['pt-001']);
  assert.deepEqual(ids({ place: '2' }), ['pt-001']);
  assert.deepEqual(ids({ place: 'none' }), ['pc-001']);
  assert.equal(rows[0].no, 'PT-001');
});

test('the location filter: each place by its id, and the pieces with none (or a deleted one)', () => {
  const facet = locationFacet(() => [{ id: 1, name: 'Vitrina' }]);
  assert.deepEqual([{ locationId: 1 }, { locationId: null }, { locationId: 9 }].map((i) => facet.values(i)[0]), ['1', 'none', 'none']);
  assert.deepEqual(facet.options([]).map((o) => o.label), ['Vitrina', 'Sin ubicación']);
});

test('the import file takes a Metal column, and the template has one', () => {
  const plan = importPlan(parseCsv(TEMPLATE_CSV));
  assert.equal(plan.rows[0].piece.material, 'Acero');
  assert.deepEqual(plan.ignored, []);
});
