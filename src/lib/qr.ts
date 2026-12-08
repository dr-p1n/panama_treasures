// A small QR Code encoder for short texts (a certificate code is 12 characters): byte mode, error correction M, versions 1 to 4 (up to 62 bytes).
// Pure, no imports, no network: the code of a certificate never leaves the page to be drawn. Follows ISO/IEC 18004 (finder, timing and alignment
// patterns, Reed-Solomon over GF(256) with 0x11D, the eight masks with the penalty rules, format bits with the 0x5412 xor).
// scripts/test-qr.mjs checks its structure; reading it back with a real scanner is the visual check in the wallet page.

// [data codewords per block, EC codewords per block, blocks] for level M, by version.
const M_TABLE: Record<number, { ec: number; blocks: number; data: number }> = {
  1: { ec: 10, blocks: 1, data: 16 },
  2: { ec: 16, blocks: 1, data: 28 },
  3: { ec: 26, blocks: 1, data: 44 },
  4: { ec: 18, blocks: 2, data: 64 },
};
const ALIGN: Record<number, number[]> = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26] };
export const QR_MAX_BYTES = 62;

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
}
function rsGenerator(degree: number): number[] {
  const result = new Array(degree).fill(0); result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) { result[j] = gfMul(result[j], root); if (j + 1 < degree) result[j] ^= result[j + 1]; }
    root = gfMul(root, 2);
  }
  return result;
}
function rsRemainder(data: number[], divisor: number[]): number[] {
  const result: number[] = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((c, i) => { result[i] ^= gfMul(c, factor); });
  }
  return result;
}

const bit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

/** The modules of the QR for `text` (UTF-8), true = dark. Throws if it does not fit in version 4 (62 bytes). */
export function qrModules(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0;
  for (const v of [1, 2, 3, 4]) if (bytes.length <= M_TABLE[v].data - 2) { version = v; break; }
  if (!version) throw new Error('qr: text too long');
  const t = M_TABLE[version];
  const size = version * 4 + 17;

  // 1. bit stream: mode 0100, 8-bit count, bytes, terminator, padding
  const bits: number[] = [];
  const push = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8); bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, t.data * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) codewords.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; codewords.length < t.data; pad ^= 0xec ^ 0x11) codewords.push(pad);

  // 2. Reed-Solomon per block, then interleave
  const per = t.data / t.blocks;
  const gen = rsGenerator(t.ec);
  const dataBlocks: number[][] = []; const ecBlocks: number[][] = [];
  for (let b = 0; b < t.blocks; b++) { const d = codewords.slice(b * per, (b + 1) * per); dataBlocks.push(d); ecBlocks.push(rsRemainder(d, gen)); }
  const final: number[] = [];
  for (let i = 0; i < per; i++) dataBlocks.forEach((d) => final.push(d[i]));
  for (let i = 0; i < t.ec; i++) ecBlocks.forEach((e) => final.push(e[i]));

  // 3. function patterns
  const modules: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFn: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFn = (x: number, y: number, dark: boolean) => { modules[y][x] = dark; isFn[y][x] = true; };
  for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)); const x = cx + dx; const y = cy + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const al = ALIGN[version];
  for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const drawFormat = (mask: number) => {
    const data = (0 << 3) | mask; // level M = 0
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const f = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(f, i));
    setFn(8, 7, bit(f, 6)); setFn(8, 8, bit(f, 7)); setFn(7, 8, bit(f, 8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(f, i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(f, i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(f, i));
    setFn(8, size - 8, true);
  };
  drawFormat(0); // reserves the cells

  // 4. place the data, zigzag
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j; const upward = ((right + 1) & 2) === 0; const y = upward ? size - 1 - vert : vert;
      if (!isFn[y][x] && k < final.length * 8) { modules[y][x] = bit(final[k >>> 3], 7 - (k & 7)); k++; }
    }
  }

  // 5. choose the mask with the lowest penalty
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let inv = false;
      switch (mask) {
        case 0: inv = (x + y) % 2 === 0; break;
        case 1: inv = y % 2 === 0; break;
        case 2: inv = x % 3 === 0; break;
        case 3: inv = (x + y) % 3 === 0; break;
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break;
        case 6: inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        default: inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      }
      if (!isFn[y][x] && inv) modules[y][x] = !modules[y][x];
    }
  };
  const penalty = (): number => {
    let p = 0;
    const lines = (get: (a: number, b: number) => boolean) => {
      for (let a = 0; a < size; a++) {
        let run = 1;
        for (let b = 1; b < size; b++) {
          if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p += 1; } else run = 1;
        }
        let s = 0; // finder-like 1:1:3:1:1 with 4 light modules on a side
        for (let b = 0; b < size; b++) {
          s = ((s << 1) | (get(a, b) ? 1 : 0)) & 0x7ff;
          if (b >= 10 && (s === 0b10111010000 || s === 0b00001011101)) p += 40;
        }
      }
    };
    lines((a, b) => modules[a][b]); lines((a, b) => modules[b][a]);
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) p += 3;
    }
    const dark = modules.reduce((n, r) => n + r.filter(Boolean).length, 0);
    p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    return p;
  };
  let best = 0; let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    applyMask(m); drawFormat(m);
    const s = penalty();
    if (s < bestScore) { bestScore = s; best = m; }
    applyMask(m); // xor again: undone
  }
  applyMask(best); drawFormat(best);
  return modules;
}

/** An SVG path (one square per dark module, 1 unit each) and the side of the picture including a 4-module quiet zone. */
export function qrPath(text: string): { d: string; side: number } {
  const m = qrModules(text);
  const q = 4;
  let d = '';
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  return { d, side: m.length + q * 2 };
}
