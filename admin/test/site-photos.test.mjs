import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// The panel lives on another origin than the public site. The site sends `Cross-Origin-Resource-Policy: same-origin`
// on everything, so any folder of piece photos must send `same-site` or the browser blocks the photo in the panel.
test('the public site lets the panel show its piece photos: watches, jewelry and collectibles', () => {
  const opened = read('../../public/_headers')
    .split(/\n(?=\/)/)
    .filter((block) => /^\s*Cross-Origin-Resource-Policy: same-site\s*$/m.test(block))
    .map((block) => block.split('\n')[0].trim());
  const covered = (path) => opened.some((rule) => (rule.endsWith('*') ? path.startsWith(rule.slice(0, -1)) : path === rule));

  // every site photo address the Worker hands to the panel, plus the folders the publish job fills
  const fromWorker = [...read('../src/lib/inventory.js').matchAll(/https:\/\/panamatreasures\.com(\/images\/[a-z/]+\/)/g)].map((m) => m[1]);
  assert.ok(fromWorker.length > 0, 'expected site photo addresses in inventory.js');
  for (const folder of [...fromWorker, '/images/watches/catalog/', '/images/jewelry/', '/images/collectibles/']) {
    assert.ok(covered(`${folder}pieza.png`), `${folder} is blocked for the panel (see public/_headers)`);
  }
});
