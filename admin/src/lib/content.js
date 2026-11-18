// Content rules, pure: which collections the admin edits, which fields of a record are text, and how a
// patch is validated. SQL lives in admin-db.js. The collections mirror scripts/content-modules.mjs
// (a test fails if they drift).
import { lintRecord } from '../../public/admin/lint.js';
import { cleanText } from './validate.js';

export const COLLECTIONS = [
  { file: 'faqs', name: 'FAQS', kind: 'list', label: 'Preguntas frecuentes' },
  { file: 'about', name: 'COMMITMENTS', kind: 'list', label: 'Compromisos (página Nosotros)' },
  { file: 'precious-metals', name: 'WHAT_WE_BUY', kind: 'list', label: 'Qué compramos' },
  { file: 'precious-metals', name: 'DESIGNER_JEWELRY', kind: 'object', label: 'Joyería de diseñador' },
  { file: 'precious-metals', name: 'BUY_STEPS', kind: 'list', label: 'Pasos para vender' },
  { file: 'articles', name: 'ARTICLES', kind: 'list', label: 'Artículos' },
];

export const findCollection = (file, name) => COLLECTIONS.find((c) => c.file === file && c.name === name) || null;
export const KEY_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;

const MAX_TEXT = 4000;
const MAX_PARAGRAPHS = 30;

/** Only xxxEs / xxxEn fields are copy. ids, slugs, tags, dates and tabs are structure and are never edited here. */
export const isTextField = (name) => /(Es|En)$/.test(name);

/** A short label for a record in lists: its Spanish title or question, else its key. */
export function recordLabel(data, key) {
  for (const f of ['titleEs', 'questionEs', 'titleEn', 'questionEn']) if (typeof data?.[f] === 'string' && data[f]) return data[f];
  return key;
}

/** Warning codes with their text for a record (the same lint the editor runs live). */
export const warningsOf = (data) => lintRecord(data);

const isStringArray = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/**
 * Validate a patch of text fields against the record it applies to.
 * `body` is { data: { field: value, ... }, expectedUpdatedAt? }. A field must already exist in the record
 * and keep its type (string stays string, array of paragraphs stays an array of strings).
 * Returns { d } (cleaned values) or { err: { status, code, fields } }.
 */
export function parseContentPatch(existing, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  }
  const d = {};
  const f = {};
  for (const [field, value] of Object.entries(body.data)) {
    if (!(field in existing)) { f[field] = 'unknown'; continue; }
    if (!isTextField(field)) { f[field] = 'forbidden'; continue; }
    if (typeof existing[field] === 'string') {
      if (typeof value !== 'string') { f[field] = 'invalid'; continue; }
      if (value.length > MAX_TEXT * 2) { f[field] = 'too_long'; continue; }
      d[field] = cleanText(value, MAX_TEXT);
    } else if (isStringArray(existing[field])) {
      if (!isStringArray(value)) { f[field] = 'invalid'; continue; }
      if (value.length > MAX_PARAGRAPHS) { f[field] = 'too_many'; continue; }
      if (value.some((p) => p.length > MAX_TEXT * 2)) { f[field] = 'too_long'; continue; }
      d[field] = value.map((p) => cleanText(p, MAX_TEXT)).filter((p) => p !== '');
    } else {
      f[field] = 'forbidden';
    }
  }
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  if (!Object.keys(d).length) return { err: { status: 400, code: 'invalid', fields: { body: 'empty' } } };
  let expected = null;
  if ('expectedUpdatedAt' in body) {
    expected = Number.isInteger(body.expectedUpdatedAt) && body.expectedUpdatedAt >= 0 ? body.expectedUpdatedAt : undefined;
    if (expected === undefined) return { err: { status: 400, code: 'invalid', fields: { expectedUpdatedAt: 'invalid' } } };
  }
  return { d, expectedUpdatedAt: expected };
}

/** Fields whose value actually changes: [{ field, old, new }] (deep compare for paragraph arrays). */
export function changedFields(existing, d) {
  return Object.entries(d)
    .filter(([k, v]) => JSON.stringify(existing[k]) !== JSON.stringify(v))
    .map(([k, v]) => ({ field: k, old: existing[k], new: v }));
}
