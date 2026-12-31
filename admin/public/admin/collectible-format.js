// Pure helpers for the Coleccionables screens (no DOM), so node --test can import them. Spanish labels, filtering, history lines.
import { STATUS_LABEL, formatMoney, formatWhen, FIELD_ERROR } from './format.js';

export const CATEGORY_LABEL = { coin: 'Moneda', banknote: 'Billete', medal: 'Medalla' };
export const CATEGORY_PLURAL = { coin: 'Monedas', banknote: 'Billetes', medal: 'Medallas' };
export const GRADER_LABEL = { none: 'Sin certificado', PCGS: 'PCGS', NGC: 'NGC', PMG: 'PMG', other: 'Otro' };
export const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas']];

/** Fineness in thousandths as a shop writes it: 900 -> ".900". */
export const finenessLabel = (n) => (n == null || n === '' ? '' : `.${String(n).padStart(3, '0')}`);

/** Our own number, shown on every piece: the id assigned once and never reused ("pc-001" -> "PC-001"). */
export const collectibleNo = (i) => String(i.id || '').toUpperCase();
export const collectibleTitle = (i) => [i.titleEs, i.denomination].filter(Boolean).join(' · ');

/** Search text (number, titles, country, year, grade, certificate, internal code), a status and a category. */
export function filterCollectibles(items, { q = '', status = 'all', category = 'all' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (status !== 'all' && i.status !== status) return false;
    if (category !== 'all' && i.category !== category) return false;
    const hay = `${i.id} ${i.titleEs} ${i.titleEn} ${i.issuerCountry} ${i.denomination} ${i.year} ${i.mintMark} ${i.catalogRef} ${i.material} ${i.grade} ${i.certNumber} ${i.internalCode || ''} ${i.slug}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Second line of a card: "PA · 1931 · Plata .900 · 20 g · NGC MS 63". */
export const collectibleDetail = (i) => [
  i.issuerCountry, i.year,
  [i.material, finenessLabel(i.fineness)].filter(Boolean).join(' '),
  i.weightG ? `${i.weightG} g` : null,
  i.grader && i.grader !== 'none' ? [GRADER_LABEL[i.grader] || i.grader, i.grade].filter(Boolean).join(' ') : i.grade || null,
].filter(Boolean).join(' · ');

const FIELD_LABEL = {
  created: 'Alta', photo: 'Foto', status: 'Estado', price_usd: 'Precio', category: 'Tipo', title_es: 'Título (español)', title_en: 'Título (inglés)',
  issuer_country: 'País', denomination: 'Denominación', year_text: 'Año', mint_mark: 'Marca de ceca', catalog_ref: 'N.º de catálogo', material: 'Metal',
  fineness: 'Pureza', weight_g: 'Peso (g)', diameter_mm: 'Diámetro (mm)', grader: 'Quién la graduó', grade: 'Grado', cert_number: 'N.º de certificado', internal_code: 'Código interno', location: 'Ubicación',
};
function valueOf(field, v) {
  if (v == null || v === '') return '—';
  if (field === 'status') return STATUS_LABEL[v] || v;
  if (field === 'price_usd') return formatMoney(v);
  if (field === 'category') return CATEGORY_LABEL[v] || v;
  if (field === 'grader') return GRADER_LABEL[v] || v;
  if (field === 'fineness') return finenessLabel(v);
  return v;
}

/** One line of history: "12 nov, 14:03 · dario@x.com · Grado: MS 63 → MS 64". */
export function collectibleEventLine(e) {
  const label = FIELD_LABEL[e.field] || e.field;
  const change = e.field === 'created' ? 'Alta del registro'
    : e.field === 'deleted' ? 'Pieza eliminada'
    : e.field === 'photo' ? (e.old ? 'Foto reemplazada' : 'Foto agregada')
    : e.field === 'submitted_by' ? 'Propuesta por un editor y aprobada'
    : `${label}: ${valueOf(e.field, e.old)} → ${valueOf(e.field, e.new)}`;
  return `${formatWhen(e.at)} · ${e.actor} · ${change}`;
}

const NAME = {
  status: 'Estado', priceUsd: 'Precio', category: 'Tipo', titleEs: 'Título (español)', titleEn: 'Título (inglés)', issuerCountry: 'País', denomination: 'Denominación',
  year: 'Año', mintMark: 'Marca de ceca', catalogRef: 'N.º de catálogo', material: 'Metal', fineness: 'Pureza', weightG: 'Peso', diameterMm: 'Diámetro',
  grader: 'Quién la graduó', grade: 'Grado', certNumber: 'N.º de certificado', internalCode: 'Código interno', body: 'Solicitud', expectedUpdatedAt: 'Versión',
};
const ERR = {
  ...FIELD_ERROR,
  taken: 'Ya está registrado en otra pieza',
  not_applicable: 'Solo aplica si la moneda tiene certificado (elija quién la graduó)',
  duplicate: 'Repetido en el archivo',
};
/** "Precio: Valor no válido · Año: Obligatorio" from the server's `fields` map. */
export const collectibleFieldErrors = (fields) => Object.entries(fields || {}).map(([k, v]) => `${NAME[k] || k}: ${ERR[v] || v}`).join(' · ');

/** Why a row of an import (or a piece) did not go into the collectibles approval queue, in the shop's words. */
export function collectibleRowProblem(row) {
  if (row.code === 'exists') return `Ya está en el catálogo: ${collectibleFieldErrors(row.fields)}.`;
  if (row.code === 'duplicate_in_file') return 'Repetida en el archivo (mismo certificado o mismo código interno). Revise esas filas.';
  if (row.code === 'invalid' && row.fields && Object.keys(row.fields).length) return collectibleFieldErrors(row.fields);
  return 'No se pudo leer esta fila.';
}

/** Spanish text for the outcome of one approval ({ code } from the server's `failed` list). */
export const collectibleApprovalFailure = (code) => (
  code === 'slug_taken' ? 'ya existe una pieza igual en el catálogo'
    : code === 'certificate' ? 'ese certificado ya está en otra pieza'
      : code === 'internal_code' ? 'ese código interno ya está en otra pieza'
        : code === 'not_found' ? 'ya no existe' : 'ya no estaba pendiente');

/** A draft's heading: "Balboa 1931 · 1 balboa". */
export const draftTitle = (d) => [d.titleEs, d.denomination].filter(Boolean).join(' · ');
