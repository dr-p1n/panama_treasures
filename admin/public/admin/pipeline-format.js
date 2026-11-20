// Próximamente, pure (also tested from node): turn the three sources into one list and sort it into time buckets.
// A day is a Panama calendar day 'YYYY-MM-DD'; the server sends `today`, so the browser's clock and zone never matter.

export const KIND_LABEL = { campaign: 'Campaña', catalog: 'Catálogo', video: 'Video', other: 'Otro', queue: 'Por aprobar' };
export const STATUS_LABEL = { planned: 'Planeado', ready: 'Listo', published: 'Publicado' };
export const PHASE_LABEL = { draft: 'Borrador', ready: 'Lista', upcoming: 'Programada', live: 'En vivo' };
export const BUCKETS = [
  ['queue', 'Esperan aprobación'],
  ['live', 'En curso'],
  ['late', 'Atrasado'],
  ['week', 'Próximos 7 días'],
  ['month', 'Próximos 30 días'],
  ['later', 'Más adelante'],
  ['undated', 'Sin fecha'],
  ['done', 'Publicado'],
];

const DAY = 86_400_000;
const num = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
/** Whole days from `a` to `b` (both 'YYYY-MM-DD'). */
export const daysBetween = (a, b) => Math.round((num(b) - num(a)) / DAY);

/** One flat list from the API answer. `kind` is campaign | catalog | video | other | queue. */
export function toEntries(data) {
  const out = [];
  for (const c of data.campaigns || []) {
    out.push({ key: `c:${c.id}`, source: 'campaign', kind: 'campaign', title: c.title, day: c.phase === 'live' ? c.endsOn : c.startsOn, dayLabel: c.phase === 'live' ? 'cierra' : 'inicia', phase: c.phase, detail: c.pieceCount ? `${c.pieceCount} ${c.pieceCount === 1 ? 'pieza' : 'piezas'}` : 'sin piezas', ref: c });
  }
  for (const b of data.batches || []) {
    out.push({ key: `q:${b.label}:${b.source}`, source: 'queue', kind: 'queue', title: b.source === 'import' ? (b.label || 'Archivo importado') : 'Piezas escritas a mano', day: null, count: b.count, ref: b });
  }
  for (const i of data.items || []) {
    out.push({ key: `m:${i.id}`, source: 'manual', kind: i.kind, title: i.title, day: i.dueOn, status: i.status, notes: i.notes, link: i.link, ref: i });
  }
  return out;
}

/** Which bucket an entry belongs in on `today`. */
export function bucketOf(e, today) {
  if (e.source === 'queue') return 'queue';
  if (e.source === 'manual' && e.status === 'published') return 'done';
  if (e.source === 'campaign' && e.phase === 'live') return 'live';
  if (!e.day) return 'undated';
  const n = daysBetween(today, e.day);
  if (n < 0) return 'late';
  if (n <= 7) return 'week';
  if (n <= 30) return 'month';
  return 'later';
}

/** [{ id, label, entries }] in display order, empty buckets dropped; inside a bucket, earliest day first (published: latest first). */
export function group(entries, today) {
  const by = new Map(BUCKETS.map(([id]) => [id, []]));
  for (const e of entries) by.get(bucketOf(e, today)).push(e);
  const cmp = (a, b) => (a.day || '9999').localeCompare(b.day || '9999') || a.title.localeCompare(b.title, 'es');
  return BUCKETS.map(([id, label]) => ({ id, label, entries: by.get(id).sort(id === 'done' ? (a, b) => cmp(b, a) : cmp) })).filter((g) => g.entries.length);
}

/** 'vie 27 nov' for a day string. */
export const dayLabel = (day) => (day ? new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${day}T00:00:00Z`)) : '');

/** 'hoy', 'mañana', 'en 5 días', 'hace 2 días'. */
export function relative(day, today) {
  const n = daysBetween(today, day);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  return n > 0 ? `en ${n} días` : `hace ${-n} días`;
}
