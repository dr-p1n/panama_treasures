import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The sizes are CSS, so the real check is measuring the demo in a browser at 375 px (see README). This only keeps the rules from being
// deleted by accident: a small button, a file picker and a folding header must stay at 44 px on a phone or a touch screen.
const css = readFileSync(new URL('../public/admin/admin.css', import.meta.url), 'utf8');
const touch = css.match(/@media \(max-width: 959px\), \(pointer: coarse\) \{([\s\S]*?)\n\}/)?.[1] ?? '';

test('on a phone or a touch screen the small buttons, the file picker and the text links are 44 px tall', () => {
  assert.match(touch, /\.btn\.sm \{ min-height: 44px; \}/);
  assert.match(touch, /file-selector-button \{ min-height: 44px; \}/);
  assert.match(touch, /\.tab-body a:not\(\.btn\) \{ padding-block: 14px; \}/);
  assert.match(touch, /details\.card > summary \{ padding-block: 10px; \}/);
});

test('the tick box that picks a piece lives in a 44 px label, and with a mouse the small buttons keep their 36 px', () => {
  assert.match(css, /\.dr-pick \{[^}]*width: 44px; height: 44px;/);
  assert.match(css, /\.btn\.sm \{ min-height: 36px;/); // the base size, outside the touch block
  for (const f of ['drafts.js', 'jewelry-drafts.js', 'collectible-drafts.js', 'drafts-all.js']) assert.match(readFileSync(new URL(`../public/admin/${f}`, import.meta.url), 'utf8'), /el\('label', \{ class: 'dr-pick' \}/, f);
});
