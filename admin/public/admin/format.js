// Pure helpers for the admin screens (no DOM): Spanish labels, money, filtering, history lines.
// Kept separate so node --test can import them.

export const STATUS_LABEL = { Available: 'Disponible', Reserved: 'Reservado', Sold: 'Vendido' };
export const STATUSES = ['Available', 'Reserved', 'Sold'];
export const MOVEMENT_LABEL = { Automatic: 'Automático', Quartz: 'Cuarzo', Mechanic: 'Mecánico' };

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatMoney = (n) => money.format(Number(n) || 0);

const REASON = {
  price_out_of_range: 'precio menor a $50 (casi siempre es un error de captura)',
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

/** Our own inventory number, shown on every piece: the id assigned once and never reused ("pt-001" -> "PT-001"). */
export const itemNo = (i) => String(i.id || '').toUpperCase();

/** Search text (inventory number, brand, model, reference, slug) and a status, "off-site" or "no back photo" filter (`noback`: not sold yet and no back photo uploaded from the panel). */
export function filterItems(items, { q = '', status = 'all' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (status === 'noback') { if (i.photoBack || i.status === 'Sold') return false; }
    else if (status === 'off' ? i.onSite?.state !== 'off' : status !== 'all' && i.status !== status) return false;
    const hay = `${i.id} ${i.brand} ${i.model} ${i.reference} ${i.material || ''} ${i.shopCode || ''} ${i.slug}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** The same pieces in the same order, with the sold ones after the rest. Nothing is left out. */
export const soldLast = (items) => [...items.filter((i) => i.status !== 'Sold'), ...items.filter((i) => i.status === 'Sold')];

export const itemTitle = (i) => [i.brand, i.model, i.reference].filter(Boolean).join(' ');

const FIELD_LABEL = {
  created: 'Alta', submitted_by: 'Propuesta', photo: 'Foto', status: 'Estado', price_usd: 'Precio', has_box: 'Caja', has_papers: 'Papeles',
  brand: 'Marca', model: 'Modelo', reference: 'Referencia', movement: 'Movimiento', case_size_mm: 'Tamaño (mm)', material: 'Metal', location: 'Ubicación', shop_code: 'Código de la tienda',
};
const yesNo = (v) => (v === '1' ? 'Sí' : 'No');
function eventValue(field, v) {
  if (v == null || v === '') return '—';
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
  const change = e.field === 'created' ? 'Alta del registro' : e.field === 'submitted_by' ? 'Propuesta para aprobación' : e.field === 'photo' ? (e.old ? 'Foto reemplazada' : 'Foto subida') : e.field === 'photo_back' ? (e.old ? 'Foto de atrás reemplazada' : 'Foto de atrás subida') : e.field === 'photo_side' ? (e.old ? 'Foto lateral reemplazada' : 'Foto lateral subida') : e.field === 'photo_detail' ? (e.old ? 'Foto de detalle reemplazada' : 'Foto de detalle subida') : `${label}: ${eventValue(e.field, e.old)} → ${eventValue(e.field, e.new)}`;
  return `${when(e.at)} · ${e.actor} · ${change}`;
}

/** Why a row of an import (or a piece) did not go into the approval queue, in the shop's words. `fields` is the server's per-field map. */
export function rowProblem(row) {
  if (row.code === 'exists') return 'Ya está en el catálogo (misma marca, modelo y referencia).';
  if (row.code === 'pending_exists') return 'Ya está esperando aprobación.';
  if (row.code === 'duplicate_in_file') return 'Repetida en el archivo (misma marca, modelo y referencia).';
  if (row.code === 'invalid' && row.fields && Object.keys(row.fields).length) return fieldErrors(row.fields);
  return 'No se pudo leer esta fila.';
}

export const DRAFT_STATUS_LABEL = { pending: 'Pendiente', approved: 'Aprobada', rejected: 'Rechazada', withdrawn: 'Retirada' };

/** Spanish text for the outcome of one approval ({ code } from the server's `failed` list). */
export const approvalFailure = (code) => (code === 'slug_taken' ? 'ya existe una pieza igual en el catálogo' : code === 'not_found' ? 'ya no existe' : 'ya no estaba pendiente');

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
  taken: 'Ya existe una campaña con esa dirección',
  reserved: 'Esa dirección no se puede usar',
  immutable: 'La dirección no se cambia una vez creada',
  too_many: 'Demasiados elementos',
  too_long: 'Demasiado largo',
  duplicate: 'La pieza está repetida',
  invalid_item: 'Número de pieza no válido',
  unknown_item: 'La pieza no existe en el inventario',
  invalid_price: 'Precio no válido',
  invalid_was_price: 'Precio anterior no válido',
  unknown_campaign: 'La campaña no existe',
  not_listed: 'Esa pieza no está en la lista de esa campaña',
};

/** Request field names as the shop owner knows them. */
export const FIELD_NAME = {
  status: 'Estado', priceUsd: 'Precio', hasBox: 'Caja', hasPapers: 'Papeles', brand: 'Marca', model: 'Modelo',
  reference: 'Referencia', movement: 'Movimiento', caseSizeMm: 'Tamaño de caja', material: 'Metal', body: 'Solicitud', expectedUpdatedAt: 'Versión',
  slug: 'Dirección', titleEs: 'Título (español)', titleEn: 'Título (inglés)', heroImage: 'Imagen principal', startsAt: 'Inicio', endsAt: 'Cierre',
  introEs: 'Introducción (español)', introEn: 'Introducción (inglés)', termsEs: 'Términos (español)', termsEn: 'Términos (inglés)', items: 'Piezas',
  kind: 'Tipo', title: 'Título', notes: 'Nota', link: 'Enlace (debe empezar con https://)', dueOn: 'Fecha',
  campaignId: 'Campaña', channel: 'Canal', amountUsd: 'Monto (USD)', spentOn: 'Fecha del gasto', note: 'Nota',
};

/** "Precio: Valor no válido · Modelo: Obligatorio" from the server's `fields` map. */
export const fieldErrors = (fields) =>
  Object.entries(fields || {}).map(([k, v]) => `${FIELD_NAME[k] || k}: ${FIELD_ERROR[v] || v}`).join(' · ');

const CONTENT_FIELD = {
  title: 'Título', question: 'Pregunta', answer: 'Respuesta', desc: 'Descripción', excerpt: 'Extracto', body: 'Texto del artículo',
};
/** Spanish label for a copy field's base name ("answer" for answerEs / answerEn). */
export const contentFieldLabel = (base) => CONTENT_FIELD[base] || base;

/** The text fields of a record as ordered pairs: [{ base, es, en, paragraphs }]. Structure fields (id, slug, tag, date, tab) are not copy. */
export function contentPairs(data) {
  const bases = [];
  for (const k of Object.keys(data || {})) {
    const m = k.match(/^(.*)(Es|En)$/);
    if (m && !bases.includes(m[1])) bases.push(m[1]);
  }
  return bases.map((base) => ({ base, es: data[`${base}Es`], en: data[`${base}En`], paragraphs: Array.isArray(data[`${base}Es`]) || Array.isArray(data[`${base}En`]) }));
}

/** The non-copy fields of a record, for a read-only line: "slug: x · date: y". */
export const structureLine = (data) =>
  Object.entries(data || {}).filter(([k, v]) => !/(Es|En)$/.test(k) && typeof v === 'string').map(([k, v]) => `${k}: ${v}`).join(' · ');

/** History line for a copy change. */
export function contentEventLine(e) {
  const base = String(e.field).replace(/(Es|En)$/, '');
  const lang = /Es$/.test(e.field) ? 'ES' : 'EN';
  const text = (v) => (Array.isArray(v) ? v.join(' ¶ ') : String(v ?? ''));
  const [o, n] = [text(e.old), text(e.new)];
  // Show the stretch around the first difference, not the start: that is where the edit is.
  let p = 0;
  while (p < o.length && p < n.length && o[p] === n[p]) p++;
  const start = Math.max(0, p - 12);
  const snip = (t) => `${start > 0 ? '…' : ''}${t.slice(start, start + 60)}${t.length > start + 60 ? '…' : ''}`;
  const short = (t) => snip(t);
  return `${when(e.at)} · ${e.actor} · ${contentFieldLabel(base)} (${lang}): «${short(o)}» → «${short(n)}»`;
}
