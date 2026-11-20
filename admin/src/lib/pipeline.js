// "Próximamente", pure: what a manual entry (a video to publish, a planned catalog) may contain, and how the screen's
// three sources are shaped. SQL lives in admin-db.js. Campaigns and pending pieces are read from their own tables.
import { msToPanama } from '../../public/admin/dates.js';

export const KINDS = ['video', 'catalog', 'other'];
export const STATUSES = ['planned', 'ready', 'published'];
const KEYS = ['kind', 'title', 'notes', 'link', 'dueOn', 'status'];
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, '').replace(CONTROL, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });

/** A real calendar day 'YYYY-MM-DD' (2026-02-31 is not one). */
export function validDay(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** The Panama calendar day of a unix-ms time, or null. */
export const dayOf = (ms) => (ms == null ? null : msToPanama(ms).slice(0, 10));

/** A manual entry from a POST (title and kind required) or a PATCH (`partial`), or { err }. Unknown keys are refused. */
export function parsePipeline(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => !KEYS.includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const has = (k) => k in body;
  const out = {};
  const fields = {};
  if (!partial || has('kind')) { if (KINDS.includes(body.kind)) out.kind = body.kind; else fields.kind = 'invalid'; }
  if (!partial || has('title')) { const t = clean(body.title, 120); if (t.length < 2) fields.title = 'invalid'; else out.title = t; }
  if (has('notes')) out.notes = clean(body.notes, 500); else if (!partial) out.notes = '';
  if (has('link')) {
    const l = typeof body.link === 'string' ? body.link.trim() : '';
    if (l && !(/^https:\/\/[^\s<>"']{3,480}$/.test(l))) fields.link = 'invalid'; else out.link = l;
  } else if (!partial) out.link = '';
  if (has('dueOn')) {
    if (body.dueOn === null || body.dueOn === '') out.dueOn = null;
    else if (validDay(body.dueOn)) out.dueOn = body.dueOn; else fields.dueOn = 'invalid';
  } else if (!partial) out.dueOn = null;
  if (has('status')) { if (STATUSES.includes(body.status)) out.status = body.status; else fields.status = 'invalid'; } else if (!partial) out.status = 'planned';
  if (partial && !Object.keys(fields).length && !Object.keys(out).length) return bad({ body: 'empty' });
  return Object.keys(fields).length ? bad(fields) : { d: out };
}

export const presentPipeline = (r) => ({
  id: r.id, kind: r.kind, title: r.title, notes: r.notes, link: r.link, dueOn: r.due_on ?? null, status: r.status,
  createdBy: r.created_by, updatedAt: r.updated_at, updatedBy: r.updated_by,
});

/** A campaign for the list: its phase and its Panama days. Archived ones are not "coming up" and are left out. */
export function presentCampaignRow(c, phase) {
  return { id: c.id, title: c.title_es || c.title_en || c.slug, phase, startsOn: dayOf(c.starts_at), endsOn: dayOf(c.ends_at), pieceCount: c.piece_count ?? 0 };
}
