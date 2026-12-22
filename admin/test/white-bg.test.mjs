// The white background of watch photos (public/admin/white-bg.js): the backdrop goes white, the glove and the watch stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alreadyWhite, whiten } from '../public/admin/white-bg.js';

const W = 200, H = 260;
/** A picture built from `paint(x, y)` -> [r, g, b]. */
function picture(paint) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...paint(x, y), 255], (y * W + x) * 4);
  return data;
}
const at = (data, x, y) => [...data.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)];
const inside = (x, y, x0, y0, x1, y1) => x >= x0 && x < x1 && y >= y0 && y < y1;

// Grey backdrop that darkens to the right, a black glove reaching the bottom edge, a red strap and a bright dial inside it.
const shop = (x, y) => {
  if (inside(x, y, 80, 90, 120, 130)) return [225, 225, 222];
  if (inside(x, y, 90, 130, 110, 200)) return [150, 30, 30];
  if (inside(x, y, 50, 60, 150, 260)) return [22, 22, 24];
  const v = 215 - Math.round(x * 0.4);
  return [v, v, v];
};

test('the grey backdrop turns white up to the piece; glove, strap and dial are untouched', () => {
  const data = picture(shop);
  const painted = whiten(data, W, H);
  assert.ok(painted > 0.5, `painted ${painted}`);
  for (const [x, y] of [[2, 2], [197, 2], [2, 257], [197, 257], [100, 20], [30, 150], [170, 150]]) assert.deepEqual(at(data, x, y), [255, 255, 255], `backdrop at ${x},${y}`);
  for (const [x, y] of [[100, 110], [100, 160], [60, 200], [140, 70]]) assert.deepEqual(at(data, x, y), shop(x, y), `piece at ${x},${y}`);
});

test('a light grey part of the piece that the edge cannot reach is left alone', () => {
  const data = picture(shop);
  whiten(data, W, H);
  assert.deepEqual(at(data, 82, 92), [225, 225, 222]);
});

test('a dark picture has no backdrop: nothing is painted', () => {
  const data = picture(() => [30, 30, 30]);
  assert.equal(whiten(data, W, H), 0);
  assert.deepEqual(at(data, 5, 5), [30, 30, 30]);
});

test('a picture already on white is recognised; the grey one is not', () => {
  const white = picture((x, y) => (inside(x, y, 50, 60, 150, 260) ? [22, 22, 24] : [255, 255, 255]));
  assert.equal(alreadyWhite(white, W, H), true);
  assert.equal(alreadyWhite(picture(shop), W, H), false);
});
