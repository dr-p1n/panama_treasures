// White background for watch photos, done in the browser before the upload: no model and no service. The shop photographs a watch on a
// black glove against a smooth light-grey backdrop; this finds that backdrop from the edges of the picture and paints it white, leaving
// the watch and the glove as they are. The person sees before and after and chooses; when it does not work, the advice is to edit the
// photo with an AI tool before uploading it. whiten() is pure (tested in admin/test/white-bg.test.mjs).
import { el } from './dom.js';

const MAX_SIDE = 1600;
const FOUND_MIN = 0.05; // less backdrop than this and the picture was not understood

/**
 * Paint the backdrop of `data` (RGBA bytes, w x h) white, in place. Returns the share of the picture that was painted, or 0 when no
 * backdrop was found. A pixel is backdrop when it is light, grey, smooth, follows the backdrop's overall gradient and can be reached
 * from the edge of the picture without passing through a gap thinner than 2*open+1 pixels.
 */
export function whiten(data, w, h, { minL = 62, maxChroma = 34, maxGrad = 7, tol = 30, open = 3, rim = 3 } = {}) {
  const n = w * h;
  const L = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) L[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  const grey = (i) => { const p = i * 4; return Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]) <= maxChroma; };

  // 3x3 blur, so sensor noise is not read as an edge.
  const B = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, count = 0;
      for (let Y = Math.max(0, y - 1); Y <= Math.min(h - 1, y + 1); Y++) {
        for (let X = Math.max(0, x - 1); X <= Math.min(w - 1, x + 1); X++) { sum += L[Y * w + X]; count++; }
      }
      B[y * w + x] = sum / count;
    }
  }

  const ok = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (L[i] < minL || !grey(i)) continue;
      const gx = Math.abs(B[y * w + Math.min(w - 1, x + 1)] - B[y * w + Math.max(0, x - 1)]);
      const gy = Math.abs(B[Math.min(h - 1, y + 1) * w + x] - B[Math.max(0, y - 1) * w + x]);
      if (gx <= maxGrad && gy <= maxGrad) ok[i] = 1;
    }
  }

  // Everything in `from` that is connected to the edge of the picture.
  const flood = (from) => {
    const out = new Uint8Array(n);
    const stack = new Int32Array(n);
    let top = 0;
    const push = (i) => { if (from[i] && !out[i]) { out[i] = 1; stack[top++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (top) {
      const i = stack[--top];
      const x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < n - w) push(i + w);
    }
    return out;
  };

  // The backdrop is a smooth gradient: fit a quadratic surface to what is surely backdrop, then accept only what follows it.
  const sure = flood(ok);
  const terms = (i) => { const x = (i % w) / w - 0.5, y = Math.floor(i / w) / h - 0.5; return [1, x, y, x * x, x * y, y * y]; };
  const value = (c, i) => { const x = (i % w) / w - 0.5, y = Math.floor(i / w) / h - 0.5; return c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y; };
  let coef = null;
  for (let pass = 0; pass < 3; pass++) {
    const A = Array.from({ length: 6 }, () => new Float64Array(7));
    for (let i = 0; i < n; i += 7) {
      if (!sure[i] || (coef && Math.abs(B[i] - value(coef, i)) > tol)) continue;
      const v = terms(i);
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) A[r][c] += v[r] * v[c];
        A[r][6] += v[r] * B[i];
      }
    }
    for (let c = 0; c < 6; c++) {
      let p = c;
      for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      if (Math.abs(A[c][c]) < 1e-9) return 0; // no backdrop reaching the edges
      for (let r = 0; r < 6; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 7; k++) A[r][k] -= f * A[c][k];
      }
    }
    coef = A.map((row, k) => row[6] / row[k]);
  }
  for (let i = 0; i < n; i++) if (ok[i] && Math.abs(B[i] - value(coef, i)) > tol) ok[i] = 0;

  // Opening (shrink, fill from the edge, grow back): keeps the fill from leaking into polished links through hairline gaps.
  const morph = (src, grow) => {
    const pass = (from, stride, length, lines, lineStride) => {
      const out = new Uint8Array(n);
      for (let line = 0; line < lines; line++) {
        for (let at = 0; at < length; at++) {
          let v = from[line * lineStride + at * stride];
          for (let k = Math.max(0, at - open); k <= Math.min(length - 1, at + open); k++) {
            const u = from[line * lineStride + k * stride];
            v = grow ? v | u : v & u;
          }
          out[line * lineStride + at * stride] = v;
        }
      }
      return out;
    };
    return pass(pass(src, 1, w, h, w), w, h, w, 1);
  };
  const grown = morph(flood(morph(ok, false)), true);
  const alpha = new Float32Array(n);
  let front = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (grown[i] && ok[i]) { front[i] = 1; alpha[i] = 1; }

  // The smoothness test stops a few pixels short of the piece: take those in too, fading with distance and by how light they are.
  for (let k = 1; k <= rim; k++) {
    const next = front.slice();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (front[i] || !(front[i - 1] || front[i + 1] || front[i - w] || front[i + w]) || L[i] < minL || !grey(i)) continue;
        next[i] = 1;
        alpha[i] = Math.min(1, (L[i] - minL) / 60) * (1 - (k - 1) / rim);
      }
    }
    front = next;
  }

  let painted = 0;
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    if (!a) continue;
    painted += a;
    for (let p = i * 4; p < i * 4 + 3; p++) data[p] = Math.round(data[p] * (1 - a) + 255 * a);
  }
  return painted / n;
}

/** True when the light part of the picture's edge is already white: there is nothing to do. */
export function alreadyWhite(data, w, h) {
  let light = 0, white = 0;
  const look = (i) => {
    const low = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (low > 100) { light++; if (low >= 246) white++; }
  };
  for (let x = 0; x < w; x++) { look(x); look((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { look(y * w); look(y * w + w - 1); }
  return light > 0 && white / light >= 0.9;
}

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
const transparent = (data) => { for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true; return false; };

/** 'skip' (leave the file as it is), or { before, after, found }. */
async function prepare(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const before = newCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const ctx = before.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, before.width, before.height);
  bitmap.close();
  const image = ctx.getImageData(0, 0, before.width, before.height);
  if (transparent(image.data) || alreadyWhite(image.data, before.width, before.height)) return 'skip';
  const found = whiten(image.data, before.width, before.height) >= FOUND_MIN;
  const after = newCanvas(before.width, before.height);
  after.getContext('2d').putImageData(image, 0, 0);
  return { before, after, found };
}

const AI_ADVICE = 'edite la foto con una IA antes de subirla. Pídale «pon el fondo blanco sin cambiar el reloj ni el guante» y revise que la esfera y los detalles sigan iguales.';

/** Before and after, and the person's choice: 'white', 'original' or null (nothing is uploaded). */
function choose({ before, after, found }, label) {
  return new Promise((resolve) => {
    let answer = null;
    const button = (text, value, primary) => el('button', { type: 'button', class: primary ? 'btn primary' : 'btn', onclick: () => { answer = value; dlg.close(); } }, text);
    const figure = (canvas, caption) => {
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', caption);
      return el('figure', {}, canvas, el('figcaption', { class: 'muted small' }, caption));
    };
    const cancel = button('Cancelar', null);
    const dlg = el('dialog', { class: 'dlg wb-dlg', 'aria-labelledby': 'wb-title' },
      el('h2', { id: 'wb-title' }, label),
      found
        ? el('div', { class: 'wb-compare' }, figure(before, 'Original'), figure(after, 'Con fondo blanco'))
        : el('div', { class: 'wb-compare one' }, figure(before, 'Original')),
      el('p', {}, found ? `Revise que el reloj y el guante estén completos. Si no quedó bien, ${AI_ADVICE}` : `No se pudo poner el fondo blanco en esta foto. Le recomendamos que ${AI_ADVICE}`),
      el('div', { class: 'dlg-actions' }, cancel, button('Subir la original', 'original', !found), found ? button('Subir con fondo blanco', 'white', true) : null));
    dlg.addEventListener('close', () => { dlg.remove(); resolve(answer); });
    document.body.append(dlg);
    dlg.showModal();
    dlg.querySelector('.btn.primary').focus();
  });
}

/**
 * The file to upload for a watch photo: the white-background JPG, the original, or null when the person cancels. A picture that is
 * already white or cut out, or that the browser cannot read, is returned as it is (the upload's own checks still apply).
 */
export async function withWhiteBackground(file, label = 'Fondo blanco') {
  if (!/^image\/(jpeg|png)$/.test(file.type)) return file;
  let prepared;
  try { prepared = await prepare(file); } catch { return file; }
  if (prepared === 'skip') return file;
  const answer = await choose(prepared, label);
  if (answer === null) return null;
  if (answer === 'original') return file;
  const blob = await new Promise((resolve) => prepared.after.toBlob(resolve, 'image/jpeg', 0.92));
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}
