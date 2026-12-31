// Pure helpers for the Joyas y gemas screen (no DOM), so node --test can import them. Spanish labels, filtering, history lines.
import { STATUS_LABEL, formatMoney, formatWhen, FIELD_ERROR } from './format.js';

export const CATEGORY_LABEL = {
  ring: 'Anillo', necklace: 'Collar', bracelet: 'Pulsera', earrings: 'Aretes', pendant: 'Dije', chain: 'Cadena', gem: 'Gema', other: 'Otra joya',
};
export const CATEGORY_PLURAL = {
  ring: 'Anillos', necklace: 'Collares', bracelet: 'Pulseras', earrings: 'Aretes', pendant: 'Dijes', chain: 'Cadenas', gem: 'Gemas', other: 'Otras joyas',
};
export const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas']];

/** Our own number, shown on every piece: the id assigned once and never reused ("pj-001" -> "PJ-001"). */
export const jewelNo = (i) => String(i.id || '').toUpperCase();
export const jewelTitle = (i) => [i.titleEs, i.reference].filter(Boolean).join(' · ');

/** Search text (number, titles, reference, material, stones), a status and a category. */
export function filterJewels(items, { q = '', status = 'all', category = 'all' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (status !== 'all' && i.status !== status) return false;
    if (category !== 'all' && i.category !== category) return false;
    const hay = `${i.id} ${i.titleEs} ${i.titleEn} ${i.reference} ${i.material} ${i.stones} ${i.shopCode || ''} ${i.slug}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Second line of a card: "Oro 18k · 3.2 g · Diamante 0.50 ct · caja · certificado". */
export const jewelDetail = (i) =>
  [i.material, i.weightG ? `${i.weightG} g` : null, i.stones, i.hasBox ? 'estuche' : null, i.hasCertificate ? 'certificado' : null].filter(Boolean).join(' · ');

const FIELD_LABEL = {
  created: 'Alta', photo: 'Foto', status: 'Estado', price_usd: 'Precio', has_box: 'Estuche', has_certificate: 'Certificado',
  category: 'Tipo', title_es: 'Título (español)', title_en: 'Título (inglés)', reference: 'Referencia', material: 'Material', weight_g: 'Peso (g)', stones: 'Piedras',
  location: 'Ubicación', shop_code: 'Código de la tienda',
};
const yesNo = (v) => (v === '1' ? 'Sí' : 'No');
function valueOf(field, v) {
  if (v == null || v === '') return '—';
  if (field === 'status') return STATUS_LABEL[v] || v;
  if (field === 'price_usd') return formatMoney(v);
  if (field === 'has_box' || field === 'has_certificate') return yesNo(v);
  if (field === 'category') return CATEGORY_LABEL[v] || v;
  return v;
}

/** One line of history: "12 nov, 14:03 · dario@x.com · Precio: $900 → $850". */
export function jewelEventLine(e) {
  const label = FIELD_LABEL[e.field] || e.field;
  const change = e.field === 'created' ? 'Alta del registro'
    : e.field === 'deleted' ? 'Pieza eliminada'
    : e.field === 'photo' ? (e.old ? 'Foto reemplazada' : 'Foto agregada')
    : `${label}: ${valueOf(e.field, e.old)} → ${valueOf(e.field, e.new)}`;
  return `${formatWhen(e.at)} · ${e.actor} · ${change}`;
}

const NAME = {
  status: 'Estado', priceUsd: 'Precio', hasBox: 'Estuche', hasCertificate: 'Certificado', category: 'Tipo', titleEs: 'Título (español)',
  titleEn: 'Título (inglés)', reference: 'Referencia', material: 'Material', weightG: 'Peso', stones: 'Piedras', body: 'Solicitud', expectedUpdatedAt: 'Versión',
};
const ERR = { ...FIELD_ERROR, wrong_kind_jewelry: 'Es una gema: va en «Gemas por aprobar»', wrong_kind_gem: 'No es una gema: va en «Joyas por aprobar»', kind_change: 'Una gema no pasa a joya ni al revés: cree la pieza de nuevo' };
/** "Precio: Valor no válido · Título (español): Obligatorio" from the server's `fields` map. */
export const jewelFieldErrors = (fields) => Object.entries(fields || {}).map(([k, v]) => `${NAME[k] || k}: ${ERR[v] || v}`).join(' · ');

/** Why a row of an import (or a piece) did not go into the jewelry approval queue, in the shop's words. `fields` is the server's per-field map. */
export function jewelRowProblem(row) {
  if (row.code === 'exists') return 'Ya está en el catálogo (mismo tipo, título y referencia).';
  if (row.code === 'pending_exists') return 'Ya está esperando aprobación.';
  if (row.code === 'duplicate_in_file') return 'Repetida en el archivo (mismo tipo, título y referencia). Agregue una referencia distinta a cada una.';
  if (row.code === 'invalid' && row.fields && Object.keys(row.fields).length) return jewelFieldErrors(row.fields);
  return 'No se pudo leer esta fila.';
}

/** Spanish text for the outcome of one approval ({ code } from the server's `failed` list). */
export const jewelApprovalFailure = (code) => (code === 'slug_taken' ? 'ya existe una pieza igual en el catálogo' : code === 'not_found' ? 'ya no existe' : 'ya no estaba pendiente');

/** A draft's heading: "Anillo solitario · J-001". */
export const draftTitle = (d) => [d.titleEs, d.reference].filter(Boolean).join(' · ');
