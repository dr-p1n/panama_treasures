// Canvas drawing for "Nugget Racing". Nothing here decides anything: it paints the World that nugget-logic steps. A skin is only data
// (ThemeConfig): colors, a hat and a list of obstacle looks the game already knows. What you see is the hit box (a full-width column), so it is fair.
import { GAP, H, W, mulberry32, type CoinType, type ThemeConfig } from '@/lib/nugget-logic';
import { NS, NX, PIPE_W, worldMs, type Pipe, type World } from '@/lib/nugget-logic';
import { drawScenery } from './scenery';

const COIN: Record<CoinType, { r: number; fill: string; ring: string; edge: string; square: boolean }> = {
  plata: { r: 10, fill: '#C9CDD2', ring: '#EEF1F4', edge: '#6E747B', square: false },
  oro: { r: 11, fill: '#D9B44A', ring: '#F2DA94', edge: '#8A6A1E', square: false },
  diamante: { r: 11, fill: '#8FE3F5', ring: '#E6FBFF', edge: '#2B8FA8', square: true },
};

export interface Particle { x: number; y: number; s: number; speed: number }
export function makeParticles(): Particle[] {
  const rnd = mulberry32(7);
  return Array.from({ length: 28 }, () => ({ x: rnd() * 340, y: rnd() * 540, s: 2 + Math.round(rnd() * 3), speed: 0.15 + rnd() * 0.35 }));
}

type Ctx = CanvasRenderingContext2D;

// ── obstacles: local space has the TIP (the edge toward the gap) at y = 0 and the wall at y = len ──
function column(c: Ctx, len: number, body: string, tipRound: number): void {
  c.fillStyle = body; c.beginPath(); c.roundRect(0, 0, PIPE_W, len + 12, [tipRound, tipRound, 0, 0]); c.fill();
}
const SHAPES: Record<string, (c: Ctx, len: number) => void> = {
  cane(c, len) {
    c.save(); c.beginPath(); c.roundRect(0, 0, PIPE_W, len + 12, [12, 12, 0, 0]); c.clip();
    c.fillStyle = '#F3EEE3'; c.fillRect(0, 0, PIPE_W, len + 12);
    c.fillStyle = '#C8281F';
    for (let y = -PIPE_W; y < len + 12; y += 22) { c.beginPath(); c.moveTo(0, y + PIPE_W); c.lineTo(PIPE_W, y); c.lineTo(PIPE_W, y + 11); c.lineTo(0, y + PIPE_W + 11); c.closePath(); c.fill(); }
    c.restore();
  },
  tree(c, len) {
    column(c, len, '#1F6B3A', 10);
    c.fillStyle = '#2E8B4E';
    for (let y = 6; y < len; y += 20) { c.beginPath(); c.moveTo(0, y); c.lineTo(PIPE_W / 2, y + 14); c.lineTo(PIPE_W, y); c.lineTo(PIPE_W, y + 8); c.lineTo(PIPE_W / 2, y + 22); c.lineTo(0, y + 8); c.closePath(); c.fill(); }
    c.fillStyle = '#D9B44A'; c.beginPath(); c.arc(PIPE_W / 2, 8, 4, 0, 6.3); c.fill();
  },
  snowman(c, len) {
    column(c, len, '#D9DEE6', 30);
    c.strokeStyle = '#AEB6C4'; c.lineWidth = 2;
    for (let y = 30, r = 20; y < len + 20; y += r + 22, r += 6) { c.beginPath(); c.arc(PIPE_W / 2, y, Math.min(r, 31), 0, 6.3); c.stroke(); }
    c.fillStyle = '#121722'; for (const [x, y] of [[26, 22], [38, 22]]) { c.beginPath(); c.arc(x, y, 2.4, 0, 6.3); c.fill(); }
    c.fillStyle = '#E58A2B'; c.beginPath(); c.moveTo(32, 26); c.lineTo(32, 31); c.lineTo(44, 29); c.closePath(); c.fill();
  },
  blocks(c, len) {
    column(c, len, '#3A332A', 4);
    c.strokeStyle = '#B8913A'; c.lineWidth = 2;
    for (let y = 0, row = 0; y < len + 12; y += 18, row++) {
      c.beginPath(); c.moveTo(0, y); c.lineTo(PIPE_W, y); c.stroke();
      const off = row % 2 ? 16 : 32; c.beginPath(); c.moveTo(off, y); c.lineTo(off, y + 18); c.stroke();
    }
  },
  spike(c, len) {
    column(c, len, '#4A4136', 2);
    c.fillStyle = '#6B5E4D';
    for (let x = 0; x < PIPE_W; x += 16) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 8, 18); c.lineTo(x + 16, 0); c.closePath(); c.fill(); }
    c.strokeStyle = '#B8913A'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 22); c.lineTo(PIPE_W, 22); c.stroke();
  },
  saw(c, len) {
    column(c, len, '#4A4136', 2);
    c.fillStyle = '#8D8576';
    for (let y = 4; y < len; y += 14) { c.beginPath(); c.moveTo(0, y); c.lineTo(10, y + 7); c.lineTo(0, y + 14); c.closePath(); c.fill(); c.beginPath(); c.moveTo(PIPE_W, y + 7); c.lineTo(PIPE_W - 10, y + 14); c.lineTo(PIPE_W, y + 21); c.closePath(); c.fill(); }
  },
};

function drawObstacle(c: Ctx, p: Pipe, theme: ThemeConfig): void {
  const top = SHAPES[theme.top[p.kindTop % theme.top.length]] ?? SHAPES.blocks;
  const bottom = SHAPES[theme.bottom[p.kindBottom % theme.bottom.length]] ?? SHAPES.blocks;
  c.save(); c.translate(p.x, p.gapY); c.scale(1, -1); c.beginPath(); c.rect(0, 0, PIPE_W, p.gapY); c.clip(); top(c, p.gapY); c.restore();
  const len = H - p.gapY - GAP;
  c.save(); c.translate(p.x, p.gapY + GAP); c.beginPath(); c.rect(0, 0, PIPE_W, len); c.clip(); bottom(c, len); c.restore();
}

function drawCoin(c: Ctx, type: CoinType, x: number, y: number): void {
  const k = COIN[type];
  c.save(); c.translate(x, y); if (k.square) c.rotate(Math.PI / 4);
  c.fillStyle = k.edge; c.beginPath(); if (k.square) c.rect(-k.r + 1, -k.r + 1, 2 * k.r - 2, 2 * k.r - 2); else c.arc(0, 0, k.r + 2, 0, 6.3); c.fill();
  c.fillStyle = k.ring; c.beginPath(); if (k.square) c.rect(-k.r + 3, -k.r + 3, 2 * k.r - 6, 2 * k.r - 6); else c.arc(0, 0, k.r, 0, 6.3); c.fill();
  c.fillStyle = k.fill; c.beginPath(); if (k.square) c.rect(-k.r + 6, -k.r + 6, 2 * k.r - 12, 2 * k.r - 12); else c.arc(0, 0, k.r - 3, 0, 6.3); c.fill();
  c.restore();
}

const P = (d: string) => new Path2D(d);
let nuggetPaths: { body: Path2D; shine: Path2D; mouth: Path2D; santa: Path2D; party: Path2D; partyStripes: Path2D; helmet: Path2D } | null = null;
function drawNugget(c: Ctx, y: number, vy: number, hat: ThemeConfig['hat']): void {
  nuggetPaths ??= {
    body: P('M8 14 C10 6 22 3 29 7 C37 11 38 22 34 29 C30 36 18 38 11 34 C4 30 5 20 8 14Z'), shine: P('M13 15 C15 12 18 11 21 11'), mouth: P('M18 27 C21 29.5 24 29.5 27 26'),
    santa: P('M9 11 Q17 -4 36 -2 Q31 2 31 7 Z'), party: P('M13 10 L23 -4 L31 8 Z'), partyStripes: P('M17 7 L28 5 M20 2 L26 1'), helmet: P('M8 12 C9 3 29 0 33 8 L36 10 L6 14 Z'),
  };
  const n = nuggetPaths;
  const rot = (Math.max(-25, Math.min(60, Math.round(vy * 5))) * Math.PI) / 180;
  c.save(); c.translate(NX + 22, y + 23); c.rotate(rot); c.translate(-22, -17); c.lineJoin = 'round'; c.lineCap = 'round';
  c.fillStyle = '#D9B44A'; c.strokeStyle = '#8A6A1E'; c.lineWidth = 2; c.fill(n.body); c.stroke(n.body);
  c.strokeStyle = '#F6E3A1'; c.lineWidth = 2.5; c.stroke(n.shine);
  c.fillStyle = '#0E0D0B'; for (const x of [17, 26]) { c.beginPath(); c.arc(x, x === 17 ? 21 : 20, 2.6, 0, 6.3); c.fill(); }
  c.strokeStyle = '#0E0D0B'; c.lineWidth = 2; c.stroke(n.mouth);
  if (hat === 'santa') {
    c.fillStyle = '#B3261E'; c.fill(n.santa); c.strokeStyle = '#F3EEE3'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(9, 11); c.lineTo(31, 7); c.stroke();
    c.fillStyle = '#F3EEE3'; c.beginPath(); c.arc(37, -2, 3, 0, 6.3); c.fill();
  } else if (hat === 'party') {
    c.fillStyle = '#E0338A'; c.fill(n.party); c.strokeStyle = '#F2C230'; c.lineWidth = 2; c.stroke(n.partyStripes);
    c.fillStyle = '#19A7A0'; c.beginPath(); c.arc(23, -4, 2.8, 0, 6.3); c.fill();
  } else {
    c.fillStyle = '#F2C230'; c.strokeStyle = '#8A6A1E'; c.lineWidth = 1.5; c.fill(n.helmet); c.stroke(n.helmet);
    c.fillStyle = '#FFF6D0'; c.beginPath(); c.arc(20, 5, 3, 0, 6.3); c.fill(); c.stroke();
  }
  c.restore();
}

/** Paint one frame. `time` (ms) only moves the decorative particles. */
export function drawWorld(c: Ctx, w: World, theme: ThemeConfig, parts: Particle[], time: number): void {
  c.clearRect(0, 0, W, H);
  drawScenery(c, theme, worldMs(w), w.frames === 0, time);
  c.globalAlpha = theme.partAlpha;
  parts.forEach((p, i) => { c.fillStyle = theme.parts[i % theme.parts.length]; c.fillRect(p.x, (p.y + time * 0.02 * p.speed * 10) % H, p.s, p.s); });
  c.globalAlpha = 1;
  for (const p of w.pipes) drawObstacle(c, p, theme);
  for (const p of w.pipes) for (const k of p.coins) if (!k.taken) drawCoin(c, k.type, p.x + k.dx, k.gap ? p.gapY + GAP / 2 : k.y);
  c.fillStyle = theme.ground; c.fillRect(0, H - 10, W, 10);
  drawNugget(c, w.y, w.vy, theme.hat);
}
export { NS };
