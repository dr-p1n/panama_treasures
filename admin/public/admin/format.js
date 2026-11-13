// Pure helpers for the admin screens (no DOM): Spanish labels, money, filtering, history lines.
// Kept separate so node --test can import them.

export const STATUS_LABEL = { Available: 'Disponible', Reserved: 'Reservado', Sold: 'Vendido' };
export const STATUSES = ['Available', 'Reserved', 'Sold'];
export const MOVEMENT_LABEL = { Automatic: 'Automático', Quartz: 'Cuarzo', Mechanic: 'Mecánico' };

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatMoney = (n) => money.format(Number(n) || 0);

const REASON = {
  price_out_of_range: 'precio fuera de rango ($50 a $50,000)',
  excluded_brand: 'marca fuera del catálogo',
  no_model: 'falta el modelo',
  no_photo: 'sin foto',
  not_published: 'no se publicó',
};
export const reasonLabel = (code) => REASON[code] || code;

/** Badge for a piece: { tone: 'ok'|'warn'|'off'|'muted', text }. */
export function onSiteBadge(onSite) {
  if (!onSite) return { tone: 'muted', text: 'Sin verificar' };
  if (onSite.state === 'live') return { tone: 'ok', text: 'En el sitio' };
  if (onSite.state === 'pending') return { tone: 'warn', text: onSite.isNew ? 'Nueva, sin publicar' : 'Cambios sin publicar' };
  if (onSite.state === 'off') return { tone: 'off', text: `No está en el sitio: ${(onSite.reasons || []).map(reasonLabel).join(', ')}` };
  return { tone: 'muted', text: 'Sin verificar' };
}

/** Spanish text for a warning code returned by a save ("off_site:price_out_of_range"). */
export function warningText(code) {
  const [kind, reason] = String(code).split(':');
  return kind === 'off_site' ? `Guardado, pero no saldrá en el sitio: ${reasonLabel(reason)}.` : String(code);
}

/** Search text (brand, model, reference, slug) and a status or "off-site" filter. */
export function filterItems(items, { q = '', status = 'all' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (status === 'off' ? i.onSite?.state !== 'off' : status !== 'all' && i.status !== status) return false;
    const hay = `${i.brand} ${i.model} ${i.reference} ${i.slug}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const itemTitle = (i) => [i.brand, i.model, i.reference].filter(Boolean).join(' ');

const FIELD_LABEL = {
  created: 'Alta', status: 'Estado', price_usd: 'Precio', has_box: 'Caja', has_papers: 'Papeles',
  brand: 'Marca', model: 'Modelo', reference: 'Referencia', movement: 'Movimiento', case_size_mm: 'Tamaño (mm)',
};
const yesNo = (v) => (v === '1' ? 'Sí' : 'No');
function eventValue(field, v) {
  if (v == null) return '—';
  if (field === 'status') return STATUS_LABEL[v] || v;
  if (field === 'price_usd') return formatMoney(v);
  if (field === 'has_box' || field === 'has_papers') return yesNo(v);
  if (field === 'movement') return MOVEMENT_LABEL[v] || v;
  return v;
}

const when = (ts) => new Date(ts).toLocaleString('es-PA', { timeZone: 'America/Panama', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const formatWhen = when;

/** One line of history: "12 nov, 14:03 · ventas@x.com · Precio: $9,000 → $8,500". */
export function eventLine(e) {
  const label = FIELD_LABEL[e.field] || e.field;
  const change = e.field === 'created' ? 'Alta del registro' : `${label}: ${eventValue(e.field, e.old)} → ${eventValue(e.field, e.new)}`;
  return `${when(e.at)} · ${e.actor} · ${change}`;
}

/** Banner copy from the publish state. */
export function publishBanner(p) {
  if (!p) return null;
  if (p.unpublished) return { tone: 'warn', text: 'Hay cambios sin publicar. El sitio público todavía muestra la versión anterior.' };
  return { tone: 'ok', text: p.lastPublishedAt ? `El sitio está al día. Última publicación: ${when(p.lastPublishedAt)}.` : 'Todavía no se registró ninguna publicación.' };
}

/** Spanish text for an API field error code. */
export const FIELD_ERROR = {
  invalid: 'Valor no válido',
  required: 'Obligatorio',
  forbidden: 'Su rol no puede cambiar este campo',
  unknown: 'Campo desconocido',
};

/** Request field names as the shop owner knows them. */
export const FIELD_NAME = {
  status: 'Estado', priceUsd: 'Precio', hasBox: 'Caja', hasPapers: 'Papeles', brand: 'Marca', model: 'Modelo',
  reference: 'Referencia', movement: 'Movimiento', caseSizeMm: 'Tamaño de caja', body: 'Solicitud', expectedUpdatedAt: 'Versión',
};

/** "Precio: Valor no válido · Modelo: Obligatorio" from the server's `fields` map. */
export const fieldErrors = (fields) =>
  Object.entries(fields || {}).map(([k, v]) => `${FIELD_NAME[k] || k}: ${FIELD_ERROR[v] || v}`).join(' · ');
