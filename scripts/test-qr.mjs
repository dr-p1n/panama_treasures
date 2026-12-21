// Structure of the QR encoder used for the certificate in the wallet. Reading it back with a real scanner is the visual check (BarcodeDetector in the browser).
//   node --test scripts/test-qr.mjs        # npm run test:qr
import test from 'node:test';
import assert from 'node:assert/strict';
import { qrModules, qrPath } from '../src/lib/qr.ts';

test('a certificate code fits in version 1 (21 x 21) and a longer text grows the version', () => {
  assert.equal(qrModules('PT-ABCD-EFGH').length, 21);
  assert.equal(qrModules('x'.repeat(14)).length, 21);
  assert.equal(qrModules('x'.repeat(15)).length, 25);
  assert.equal(qrModules('x'.repeat(26)).length, 25);
  assert.equal(qrModules('x'.repeat(27)).length, 29);
  assert.equal(qrModules('x'.repeat(42)).length, 29);
  assert.equal(qrModules('x'.repeat(43)).length, 33);
  assert.equal(qrModules('x'.repeat(62)).length, 33);
  assert.throws(() => qrModules('x'.repeat(63)), /too long/);
});

test('finder patterns, timing lines and the dark module are where the standard puts them', () => {
  const m = qrModules('PT-ABCD-EFGH'); const n = m.length;
  for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const ring = Math.max(Math.abs(i - 3), Math.abs(j - 3));
      assert.equal(m[oy + j][ox + i], ring !== 2, `finder at ${ox},${oy} cell ${i},${j}`);
    }
  }
  for (let i = 8; i < n - 8; i++) { assert.equal(m[6][i], i % 2 === 0); assert.equal(m[i][6], i % 2 === 0); }
  assert.equal(m[n - 8][8], true);
});

test('deterministic, different text gives a different picture, and the SVG path adds a 4-module quiet zone', () => {
  assert.deepEqual(qrModules('PT-ABCD-EFGH'), qrModules('PT-ABCD-EFGH'));
  assert.notDeepEqual(qrModules('PT-ABCD-EFGH'), qrModules('PT-ABCD-EFGJ'));
  const p = qrPath('PT-ABCD-EFGH');
  assert.equal(p.side, 21 + 8);
  assert.match(p.d, /^M\d+ \d+h1v1h-1z/);
});
