import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { photoSources, previewLines } from '../public/admin/piece-preview-format.js';

test('photoSources: the uploaded photo first, then the site photo, no repeats, nothing empty', () => {
  assert.deepEqual(photoSources({ photo: { url: 'https://m/x.jpg' }, siteImage: 'https://s/x.png' }), ['https://m/x.jpg', 'https://s/x.png']);
  assert.deepEqual(photoSources({ photo: null, siteImage: 'https://s/x.png' }), ['https://s/x.png']);
  assert.deepEqual(photoSources({ photo: { url: 'https://s/x.png' }, siteImage: 'https://s/x.png' }), ['https://s/x.png']);
  assert.deepEqual(photoSources({ photo: null }), []); // a jewelry piece without photo
  assert.deepEqual(photoSources(null), []);
});

test('previewLines: price and state on one line, empty parts dropped', () => {
  assert.deepEqual(previewLines({ price: '$3,800', statusLabel: 'Disponible', detail: 'Automático · 39 mm', badge: { tone: 'ok', text: 'En el sitio' } }),
    { headline: '$3,800 · Disponible', detail: 'Automático · 39 mm', badge: { tone: 'ok', text: 'En el sitio' } });
  assert.deepEqual(previewLines({ price: '$900' }), { headline: '$900', detail: '', badge: null });
});

test('both inventory screens draw the small photo and open the same preview window', () => {
  for (const f of ['inventory.js', 'jewelry.js']) {
    const src = readFileSync(new URL(`../public/admin/${f}`, import.meta.url), 'utf8');
    assert.match(src, /from '\.\/piece-preview\.js'/, f);
    assert.match(src, /thumb\(item, /, f);
    assert.match(src, /openPreview\(item, /, f);
  }
});

test('the thumbnail is a 80 px button, so it is a real tap target', () => {
  const css = readFileSync(new URL('../public/admin/admin.css', import.meta.url), 'utf8');
  assert.match(css, /\.item-thumb \{[^}]*width: 80px; height: 80px;/);
});

test('the three "Por aprobar" lists (relojes, joyas y gemas, todas) draw the small photo too', () => {
  for (const f of ['drafts.js', 'jewelry-drafts.js', 'drafts-all.js']) {
    const src = readFileSync(new URL(`../public/admin/${f}`, import.meta.url), 'utf8');
    assert.match(src, /import \{ draftThumb \} from '\.\/piece-preview\.js'/, f);
    assert.match(src, /draftThumb\(d, /, f);
  }
});

test('photoSources: a watch tries the site photo as .png and then .jpg (16 old pieces are .jpg)', () => {
  const urls = ['https://s/x.png', 'https://s/x.jpg'];
  assert.deepEqual(photoSources({ photo: null, siteImages: urls, siteImage: urls[0] }), urls);
  assert.deepEqual(photoSources({ photo: { url: 'https://m/x.jpg' }, siteImages: urls }), ['https://m/x.jpg', ...urls]);
});
