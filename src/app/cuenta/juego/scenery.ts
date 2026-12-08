// The landscape behind Nugget. It only paints: it never touches the rules. It scrolls in layers (far ones slower: parallax) and it PROGRESSES with the
// time of the run: every STAGE_MS the scene changes (4 stages, the last one stays) with a short cross-fade. The colors of the sky and the obstacles of
// the skin decide which family of landscape is painted (snow village for the Christmas obstacles, a mine for the blocks, spikes and saws).
import { H, W, type ThemeConfig } from '@/lib/nugget-logic';

type Ctx = CanvasRenderingContext2D;

export const STAGE_MS = 12000;
const FADE_MS = 2500;
const GROUND = 10;
const SPEED_PX_S = 156; // the obstacles' speed (2.6 px per frame at 60 fps): layers are a fraction of it

const hash = (n: number): number => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lerpColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hex(a); const [r2, g2, b2] = hex(b);
  return `rgb(${Math.round(mix(r1, r2, t))},${Math.round(mix(g1, g2, t))},${Math.round(mix(b1, b2, t))})`;
}

/** A repeating ridge. `peaks` = straight lines between random heights (mountains, stalagmites); otherwise smooth (hills). Painted from `base` toward `edge`. */
function ridge(c: Ctx, off: number, o: { step: number; n: number; base: number; amp: number; salt: number; peaks: boolean; edge: number; fill: string; line?: string }): void {
  const pts: [number, number][] = [];
  for (let x = 0; x <= W + 10; x += 10) {
    const u = (x + off) / o.step; const i = Math.floor(u); const f = u - i;
    const h0 = hash((((i % o.n) + o.n) % o.n) + o.salt); const h1 = hash((((i + 1) % o.n) + o.n) % o.n + o.salt);
    const h = mix(h0, h1, o.peaks ? f : smooth(f));
    pts.push([x, o.base + (o.edge > o.base ? -1 : 1) * h * o.amp]);
  }
  c.beginPath(); c.moveTo(0, o.edge); for (const [x, y] of pts) c.lineTo(x, y); c.lineTo(W + 10, o.edge); c.closePath(); c.fillStyle = o.fill; c.fill();
  if (o.line) { c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = o.line; c.lineWidth = 1.5; c.stroke(); }
}

function stars(c: Ctx, ms: number, count: number, maxY: number): void {
  for (let i = 0; i < count; i++) {
    const tw = 0.5 + 0.5 * Math.sin(ms / 700 + i * 1.7);
    c.fillStyle = '#F3EEE3';
    const a = c.globalAlpha; c.globalAlpha = a * (0.25 + 0.5 * tw);
    c.fillRect(hash(i + 1) * W, hash(i + 77) * maxY, 1.6, 1.6); c.globalAlpha = a;
  }
}

function pines(c: Ctx, off: number, o: { gap: number; scale: number; fill: string; snow?: string; salt: number }): void {
  const n = Math.ceil((W + 80) / o.gap); const period = n * o.gap;
  for (let k = 0; k < n; k++) {
    const x = (((k * o.gap - off) % period) + period) % period - 40;
    const h = (34 + hash(k + o.salt) * 34) * o.scale; const w = h * 0.5; const y = H - GROUND;
    c.fillStyle = o.fill; c.beginPath();
    for (let t = 0; t < 3; t++) { const top = y - h + (t * h) / 3.4; const bw = w * (0.55 + t * 0.3); c.moveTo(x, top); c.lineTo(x + bw, top + h * 0.42); c.lineTo(x - bw, top + h * 0.42); c.closePath(); }
    c.fill();
    if (o.snow) { c.fillStyle = o.snow; c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + w * 0.5, y - h + h * 0.2); c.lineTo(x - w * 0.5, y - h + h * 0.2); c.closePath(); c.fill(); }
  }
}

function houses(c: Ctx, off: number, ms: number): void {
  const gap = 170; const n = Math.ceil((W + 120) / gap); const period = n * gap;
  for (let k = 0; k < n; k++) {
    const x = (((k * gap - off) % period) + period) % period - 60; const y = H - GROUND;
    const w = 46 + hash(k + 5) * 14; const h = 30 + hash(k + 9) * 10;
    c.fillStyle = '#0B0F1C'; c.fillRect(x, y - h, w, h);
    c.fillStyle = '#0B0F1C'; c.beginPath(); c.moveTo(x - 6, y - h); c.lineTo(x + w / 2, y - h - 20); c.lineTo(x + w + 6, y - h); c.closePath(); c.fill();
    c.fillStyle = '#E9E6DF'; c.beginPath(); c.moveTo(x - 6, y - h); c.lineTo(x + w / 2, y - h - 20); c.lineTo(x + w / 2 + 8, y - h - 12); c.lineTo(x + w / 2 - 8, y - h - 12); c.closePath(); c.globalAlpha *= 0.55; c.fill(); c.globalAlpha /= 0.55;
    const lit = 0.75 + 0.25 * Math.sin(ms / 500 + k * 2);
    const a = c.globalAlpha; c.globalAlpha = a * lit; c.fillStyle = '#F2C45A';
    c.fillRect(x + 8, y - h + 8, 9, 9); c.fillRect(x + w - 17, y - h + 8, 9, 9); c.globalAlpha = a;
  }
}

function aurora(c: Ctx, ms: number): void {
  const bands: [string, number, number][] = [['#3FD6A0', 70, 0], ['#7B6CF0', 110, 2.1], ['#3FD6A0', 150, 4.2]];
  const a0 = c.globalAlpha;
  for (const [col, y0, ph] of bands) {
    const g = c.createLinearGradient(0, y0 - 40, 0, y0 + 90); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.globalAlpha = a0 * 0.2;
    for (let x = 0; x < W; x += 5) { const dy = Math.sin(x / 55 + ms / 1600 + ph) * 22 + Math.sin(x / 23 + ms / 900) * 6; c.fillRect(x, y0 + dy - 40, 5, 130); }
  }
  c.globalAlpha = a0;
}

// ── the mine ──
function posts(c: Ctx, off: number, ms: number, lanterns: boolean): void {
  const gap = 200; const n = Math.ceil((W + 120) / gap); const period = n * gap;
  for (let k = 0; k < n; k++) {
    const x = (((k * gap - off) % period) + period) % period - 40;
    c.fillStyle = '#2A2218'; c.fillRect(x, 0, 9, H); c.fillRect(x + 62, 0, 9, H); c.fillRect(x - 6, 42, 83, 10);
    c.strokeStyle = '#2A2218'; c.lineWidth = 6; c.beginPath(); c.moveTo(x + 9, 52); c.lineTo(x + 30, 84); c.moveTo(x + 62, 52); c.lineTo(x + 41, 84); c.stroke();
    if (lanterns) {
      const f = 0.7 + 0.3 * Math.sin(ms / 260 + k * 3); const a = c.globalAlpha;
      const g = c.createRadialGradient(x + 35, 66, 2, x + 35, 66, 70); g.addColorStop(0, 'rgba(255,200,90,0.45)'); g.addColorStop(1, 'rgba(255,200,90,0)');
      c.globalAlpha = a * f; c.fillStyle = g; c.fillRect(x - 40, 0, 150, 160); c.globalAlpha = a;
      c.fillStyle = '#F2C45A'; c.fillRect(x + 31, 56, 8, 12);
    }
  }
}

function crystals(c: Ctx, off: number, ms: number): void {
  const gap = 150; const n = Math.ceil((W + 120) / gap); const period = n * gap; const cols = ['#5ED3EE', '#9B7CF0', '#5ED3EE'];
  for (let k = 0; k < n; k++) {
    const x = (((k * gap - off) % period) + period) % period - 40; const y = H - GROUND;
    for (let j = 0; j < 3; j++) {
      const h = 28 + hash(k * 3 + j + 13) * 46; const bx = x + j * 15 - 10; const w = 11 + hash(k + j) * 6;
      const glow = 0.55 + 0.25 * Math.sin(ms / 600 + k + j);
      const a = c.globalAlpha; c.globalAlpha = a * glow; c.fillStyle = cols[(k + j) % 3];
      c.beginPath(); c.moveTo(bx, y); c.lineTo(bx + w * 0.3, y - h); c.lineTo(bx + w, y - h * 0.8); c.lineTo(bx + w * 1.2, y); c.closePath(); c.fill();
      c.globalAlpha = a * 0.4; c.fillStyle = '#FFFFFF'; c.beginPath(); c.moveTo(bx + w * 0.3, y - h); c.lineTo(bx + w * 0.5, y - h * 0.5); c.lineTo(bx + w * 0.2, y); c.lineTo(bx, y); c.closePath(); c.fill(); c.globalAlpha = a;
    }
  }
}

function veins(c: Ctx, off: number, ms: number): void {
  c.lineCap = 'round'; const a = c.globalAlpha;
  for (let k = 0; k < 5; k++) {
    const baseY = 90 + k * 85; c.beginPath();
    for (let x = -10; x <= W + 10; x += 8) { const u = x + off; const y = baseY + Math.sin(u / 60 + k * 2) * 18 + Math.sin(u / 19 + k) * 4; if (x === -10) c.moveTo(x, y); else c.lineTo(x, y); }
    c.strokeStyle = '#D9B44A'; c.lineWidth = 2.5; c.globalAlpha = a * (0.22 + 0.1 * Math.sin(ms / 700 + k)); c.stroke();
  }
  c.globalAlpha = a;
  const g = c.createLinearGradient(0, H - 130, 0, H); g.addColorStop(0, 'rgba(217,180,74,0)'); g.addColorStop(1, 'rgba(217,150,40,0.35)');
  c.fillStyle = g; c.fillRect(0, H - 130, W, 130);
}

// ── stages ──
interface Scene { sky: [string, string]; layers: (c: Ctx, o: (f: number) => number, ms: number) => void }

const SNOW: Scene[] = [
  { sky: ['#243056', '#3A3F63'], layers(c, o) { ridge(c, o(0.1), { step: 90, n: 12, base: H - 90, amp: 70, salt: 3, peaks: false, edge: H, fill: '#2E3659' }); ridge(c, o(0.25), { step: 70, n: 14, base: H - GROUND, amp: 70, salt: 8, peaks: false, edge: H, fill: '#1E2542' }); pines(c, o(0.5), { gap: 58, scale: 0.9, fill: '#141B33', snow: 'rgba(233,230,223,0.5)', salt: 2 }); } },
  { sky: ['#161D38', '#262B4C'], layers(c, o, ms) { ridge(c, o(0.1), { step: 90, n: 12, base: H - 100, amp: 80, salt: 4, peaks: false, edge: H, fill: '#232A4A' }); houses(c, o(0.35), ms); pines(c, o(0.5), { gap: 70, scale: 0.8, fill: '#0F1428', salt: 6 }); } },
  { sky: ['#0B1022', '#161B35'], layers(c, o, ms) { stars(c, ms, 36, H * 0.55); ridge(c, o(0.08), { step: 80, n: 10, base: H - 80, amp: 190, salt: 5, peaks: true, edge: H, fill: '#1A2142', line: 'rgba(233,230,223,0.28)' }); ridge(c, o(0.2), { step: 60, n: 12, base: H - GROUND, amp: 110, salt: 11, peaks: true, edge: H, fill: '#10152B' }); pines(c, o(0.5), { gap: 52, scale: 1.1, fill: '#0A0E1E', salt: 3 }); } },
  { sky: ['#060B18', '#10202E'], layers(c, o, ms) { stars(c, ms, 44, H * 0.5); aurora(c, ms); ridge(c, o(0.08), { step: 80, n: 10, base: H - 80, amp: 190, salt: 5, peaks: true, edge: H, fill: '#141C38', line: 'rgba(160,240,220,0.3)' }); ridge(c, o(0.2), { step: 60, n: 12, base: H - GROUND, amp: 110, salt: 11, peaks: true, edge: H, fill: '#0C1226' }); pines(c, o(0.5), { gap: 52, scale: 1.1, fill: '#080B18', salt: 3 }); } },
];

const MINE: Scene[] = [
  { sky: ['#241D13', '#1A150E'], layers(c, o, ms) { ridge(c, o(0.1), { step: 80, n: 12, base: 0, amp: 90, salt: 21, peaks: true, edge: 0, fill: '#211B12' }); posts(c, o(0.3), ms, false); ridge(c, o(0.5), { step: 90, n: 9, base: H - GROUND, amp: 36, salt: 31, peaks: true, edge: H, fill: '#17120B' }); } },
  { sky: ['#17120C', '#100D09'], layers(c, o, ms) { ridge(c, o(0.1), { step: 70, n: 13, base: 0, amp: 120, salt: 22, peaks: true, edge: 0, fill: '#1A150E' }); posts(c, o(0.3), ms, true); ridge(c, o(0.5), { step: 90, n: 9, base: H - GROUND, amp: 40, salt: 33, peaks: true, edge: H, fill: '#120E08' }); } },
  { sky: ['#0F1322', '#150F26'], layers(c, o, ms) { ridge(c, o(0.1), { step: 70, n: 13, base: 0, amp: 140, salt: 24, peaks: true, edge: 0, fill: '#141029' }); crystals(c, o(0.35), ms); ridge(c, o(0.5), { step: 90, n: 9, base: H - GROUND, amp: 30, salt: 35, peaks: true, edge: H, fill: '#0C0A18' }); } },
  { sky: ['#2A1507', '#1B0F06'], layers(c, o, ms) { veins(c, o(0.2), ms); ridge(c, o(0.1), { step: 70, n: 13, base: 0, amp: 130, salt: 26, peaks: true, edge: 0, fill: '#241209' }); crystals(c, o(0.35), ms); ridge(c, o(0.5), { step: 90, n: 9, base: H - GROUND, amp: 34, salt: 37, peaks: true, edge: H, fill: '#150B05' }); } },
];

export function sceneryFamily(theme: ThemeConfig): 'nieve' | 'mina' {
  return theme.top.some((s) => s === 'blocks' || s === 'spike' || s === 'saw') ? 'mina' : 'nieve';
}

/** `ms` = time of the run (0 while waiting: the first scene, drifting slowly). `time` = the page clock, only for the idle drift. */
export function drawScenery(c: Ctx, theme: ThemeConfig, ms: number, idle: boolean, time: number): void {
  const scenes = sceneryFamily(theme) === 'mina' ? MINE : SNOW;
  const clock = idle ? 0 : ms;
  const stage = Math.min(scenes.length - 1, Math.floor(clock / STAGE_MS));
  const next = Math.min(scenes.length - 1, stage + 1);
  const into = clock - stage * STAGE_MS;
  const t = stage === next ? 0 : smooth(Math.max(0, Math.min(1, (into - (STAGE_MS - FADE_MS)) / FADE_MS)));
  const travel = idle ? time * 0.001 * SPEED_PX_S * 0.25 : (ms / 1000) * SPEED_PX_S;
  const o = (f: number): number => travel * f;
  const sky = (i: number): [string, string] => scenes[i].sky;
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, lerpColor(sky(stage)[0], sky(next)[0], t)); g.addColorStop(1, lerpColor(sky(stage)[1], sky(next)[1], t));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.globalAlpha = 1; scenes[stage].layers(c, o, clock);
  if (t > 0) { c.globalAlpha = t; scenes[next].layers(c, o, clock); }
  c.globalAlpha = 1;
}
