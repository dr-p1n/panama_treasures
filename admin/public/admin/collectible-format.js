// Pure helpers for the Coleccionables screen (no DOM), so node --test can import them. Spanish labels, filtering, history lines.
import { STATUS_LABEL, formatMoney, formatWhen, FIELD_ERROR } from './format.js';

export const CATEGORY_LABEL = { coin: 'Monedas y billetes', card: 'Cartas y tarjetas', figure: 'Figuras y juguetes', art: 'Arte y memorabilia' };
export const CATEGORY_PLURAL = CATEGORY_LABEL;
export const CONDITION_LABEL = { new: 'Nuevo', excellent: 'Excelente', good: 'Buen estado', fair: 'Regular' };
export const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas']];

/** Our own number, shown on every piece: the id assigned once and never reused ("pc-001" -> "PC-001"). */
export const collectibleNo = (i) => String(i.id || '').toUpperCase();
export const collectibleTitle = (i) => [i.titleEs, i.reference].filter(Boolean).join(' · ');

/** Search text (number, titles, reference, material, year), a status and a category. */
export function filterCollectibles(items, { q = '', status = 'all', category = 'all' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (status !== 'all' && i.status !== status) return false;
    if (category !== 'all' && i.category !== category) return false;
    const hay = `${i.id} ${i.titleEs} ${i.titleEn} ${i.reference} ${i.material} ${i.yearText} ${i.slug}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Second line of a card: "Plata .900 · 26.7 g · 1921 · Excelente · certificado". */
export const collectibleDetail = (i) =>
  [i.material, i.weightG ? `${i.weightG} g` : null, i.yearText, CONDITION_LABEL[i.condition] || null, i.hasBox ? 'estuche' : null, i.hasCertificate ? 'certificado' : null].filter(Boolean).join(' · ');

const FIELD_LABEL = {
  created: 'Alta', photo: 'Foto', status: 'Estado', price_usd: 'Precio', has_box: 'Estuche', has_certificate: 'Certificado',
  category: 'Tipo', title_es: 'Título (español)', title_en: 'Título (inglés)', reference: 'Referencia', material: 'Material', weight_g: 'Peso (g)',
  year_text: 'Año o época', condition: 'Estado de conservación',
};
const yesNo = (v) => (v === '1' ? 'Sí' : 'No');
function valueOf(field, v) {
  if (v == null || v === '') return '—';
  if (field === 'status') return STATUS_LABEL[v] || v;
  if (field === 'price_usd') return formatMoney(v);
  if (field === 'has_box' || field === 'has_certificate') return yesNo(v);
  if (field === 'category') return CATEGORY_LABEL[v] || v;
  if (field === 'condition') return CONDITION_LABEL[v] || v;
  return v;
}

/** One line of history: "12 nov, 14:03 · dario@x.com · Precio: $900 → $850". */
export function collectibleEventLine(e) {
  const label = FIELD_LABEL[e.field] || e.field;
  const change = e.field === 'created' ? 'Alta del registro'
    : e.field === 'deleted' ? 'Pieza eliminada'
    : e.field === 'photo' ? (e.old ? 'Foto reemplazada' : 'Foto agregada')
    : `${label}: ${valueOf(e.field, e.old)} → ${valueOf(e.field, e.new)}`;
  return `${formatWhen(e.at)} · ${e.actor} · ${change}`;
}

const NAME = {
  status: 'Estado', priceUsd: 'Precio', hasBox: 'Estuche', hasCertificate: 'Certificado', category: 'Tipo', titleEs: 'Título (español)',
  titleEn: 'Título (inglés)', reference: 'Referencia', material: 'Material', weightG: 'Peso', yearText: 'Año o época', condition: 'Conservación',
  body: 'Solicitud', expectedUpdatedAt: 'Versión',
};
/** "Precio: Valor no válido · Título (español): Obligatorio" from the server's `fields` map. */
export const collectibleFieldErrors = (fields) => Object.entries(fields || {}).map(([k, v]) => `${NAME[k] || k}: ${FIELD_ERROR[v] || v}`).join(' · ');

/** Why a row of an import (or a piece) did not go into the collectibles approval queue, in the shop's words. `fields` is the server's per-field map. */
export function collectibleRowProblem(row) {
  if (row.code === 'exists') return 'Ya está en el catálogo (mismo tipo, título y referencia).';
  if (row.code === 'pending_exists') return 'Ya está esperando aprobación.';
  if (row.code === 'duplicate_in_file') return 'Repetida en el archivo (mismo tipo, título y referencia). Agregue una referencia distinta a cada una.';
  if (row.code === 'invalid' && row.fields && Object.keys(row.fields).length) return collectibleFieldErrors(row.fields);
  return 'No se pudo leer esta fila.';
}

/** Spanish text for the outcome of one approval ({ code } from the server's `failed` list). */
export const collectibleApprovalFailure = (code) => (code === 'slug_taken' ? 'ya existe una pieza igual en el catálogo' : code === 'not_found' ? 'ya no existe' : 'ya no estaba pendiente');

/** A draft's heading: "Morgan Dollar · MD-1921". */
export const draftTitle = (d) => [d.titleEs, d.reference].filter(Boolean).join(' · ');
