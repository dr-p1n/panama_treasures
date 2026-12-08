// La carrera de Nugget in the admin: the shapes and rules the screens AND the server share (a file under public/admin/ because the client cannot
// import from src/). Pure: no DOM, no SQL. The customer site has its own TypeScript copy of the game rules (src/lib/nugget-logic.ts);
// scripts/test-nugget.mjs checks that both agree. All texts are Spanish DRAFTS until Julio approves them.

export const RUN_STATUS_LABEL = { open: 'Abierta', accepted: 'Válida', rejected: 'Descartada' };
export const HATS = ['santa', 'helmet', 'party'];
export const HAT_LABEL = { santa: 'Gorro de Santa', helmet: 'Casco de minero', party: 'Gorro de fiesta' };
export const OBSTACLE_SHAPES = ['cane', 'tree', 'snowman', 'blocks', 'spike', 'saw'];
export const SHAPE_LABEL = { cane: 'Bastón', tree: 'Arbolito', snowman: 'Muñeco de nieve', blocks: 'Bloques', spike: 'Picos', saw: 'Roca dentada' };
const COLOR = /^#[0-9a-fA-F]{6}$/;

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** Same rules as parseThemeConfig in src/lib/nugget-logic.ts: a skin is data (colors, one hat, shapes the game already draws). */
export function parseThemeConfig(raw) {
  let v = raw;
  if (typeof raw === 'string') {
    if (raw.length > 4000) return { ok: false, fields: ['config'] };
    try { v = JSON.parse(raw); } catch { return { ok: false, fields: ['config'] }; }
  }
  const o = v && typeof v === 'object' ? v : {};
  const bad = [];
  const label = text(o.label, 40); if (!label) bad.push('label');
  const hint = text(o.hint, 140); if (!hint) bad.push('hint');
  const bg = typeof o.bg === 'string' && COLOR.test(o.bg) ? o.bg : ''; if (!bg) bad.push('bg');
  const ground = typeof o.ground === 'string' && COLOR.test(o.ground) ? o.ground : ''; if (!ground) bad.push('ground');
  const hat = HATS.includes(o.hat) ? o.hat : ''; if (!hat) bad.push('hat');
  const parts = Array.isArray(o.parts) ? o.parts.filter((c) => typeof c === 'string' && COLOR.test(c)).slice(0, 6) : []; if (!parts.length) bad.push('parts');
  const alpha = Number(o.partAlpha); if (!(alpha >= 0.05 && alpha <= 1)) bad.push('partAlpha');
  const shapes = (l) => (Array.isArray(l) ? l.filter((s) => OBSTACLE_SHAPES.includes(s)).slice(0, 6) : []);
  const top = shapes(o.top); if (!top.length) bad.push('top');
  const bottom = shapes(o.bottom); if (!bottom.length) bad.push('bottom');
  if (bad.length) return { ok: false, fields: bad };
  return { ok: true, config: { label, bg, ground, hat, parts, partAlpha: alpha, hint, top, bottom } };
}

/** "María Pérez" → "María P." (what the PUBLIC table shows; the admin also sees the full name where it must contact a winner). */
export function publicName(full) {
  const parts = String(full ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Jugador';
  const first = parts[0].slice(0, 20);
  if (parts.length === 1) return first;
  const initial = Array.from(parts[1])[0]?.toUpperCase() ?? '';
  return initial ? `${first} ${initial}.` : first;
}

/** The message under a field the server refused. */
export const GAME_FIELD_ERROR = {
  prize: 'El premio puede tener hasta 120 letras.',
  amountUsd: 'Escriba el monto en dólares enteros, de $1 a $10,000.',
  enabled: 'Elija si el lingote está encendido o apagado.',
  gameId: 'Falta elegir el juego.',
  campaignId: 'Elija una campaña de la lista.',
  themeId: 'Elija un skin de la lista.',
  launchId: 'Falta elegir el lanzamiento. Recargue la pantalla.',
  label: 'Escriba el nombre del skin.',
  hint: 'Escriba la frase que ve el jugador antes de empezar.',
  bg: 'Elija un color de fondo, por ejemplo #121722.',
  ground: 'Elija un color de piso, por ejemplo #E9E6DF.',
  hat: 'Elija un sombrero de la lista.',
  parts: 'Escriba entre 1 y 6 colores de partículas, por ejemplo #F3EEE3.',
  partAlpha: 'La visibilidad de las partículas va de 0.05 a 1.',
  top: 'Elija al menos un obstáculo de arriba.',
  bottom: 'Elija al menos un obstáculo de abajo.',
  config: 'La configuración del skin no es válida.',
  id: 'Falta elegir el elemento.',
};
export const gameFieldErrors = (fields) => Object.fromEntries(Object.keys(fields || {}).map((k) => [k, GAME_FIELD_ERROR[k] || 'Revise este campo.']));
