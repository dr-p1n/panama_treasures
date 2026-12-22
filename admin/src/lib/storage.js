// Where a piece is kept and the shop's own code, for the three inventories. Pure (no SQL, no I/O); SQL lives in admin-db.js.
import { cleanText } from './validate.js';

export const MAX_LOCATIONS = 40;
export const LOCATION_MAX = 40;
export const CODE_MAX = 40;

/** Two names are the same place when only capitals or spaces differ. */
export const sameName = (a, b) => String(a).toLocaleLowerCase('es') === String(b).toLocaleLowerCase('es');

/** Validate { name } of a location. { name } or { err: { fields } }. */
export function parseLocation(body) {
  const name = cleanText(body?.name, LOCATION_MAX + 1).replace(/\s+/g, ' ');
  if (!name) return { err: { fields: { name: 'required' } } };
  if (name.length > LOCATION_MAX) return { err: { fields: { name: 'invalid' } } };
  return { name };
}

/** Who may change what: moving a piece is floor work (every role); the shop code is data of the piece (owner and editor). */
export const storageFieldsFor = (role) => (role === 'owner' || role === 'editor' ? ['locationId', 'shopCode'] : role === 'sales' ? ['locationId'] : []);

/**
 * Validate the body of PATCH /admin/api/storage/<id>: { locationId?: number | null, shopCode?: string }.
 * Returns { d } or { err: { status, code, fields } }. Whether the location exists is checked by the route.
 */
export function parseStorage(body, role) {
  const bad = (status, code, fields) => ({ err: { status, code, fields } });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad(400, 'invalid', { body: 'object' });
  const keys = Object.keys(body);
  const unknown = keys.filter((k) => k !== 'locationId' && k !== 'shopCode');
  if (unknown.length) return bad(400, 'invalid', Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  if (!keys.length) return bad(400, 'invalid', { body: 'empty' });
  const denied = keys.filter((k) => !storageFieldsFor(role).includes(k));
  if (denied.length) return bad(403, 'forbidden_field', Object.fromEntries(denied.map((k) => [k, 'forbidden'])));
  const d = {};
  if ('locationId' in body) {
    const v = body.locationId;
    if (v !== null && !(Number.isInteger(v) && v > 0 && v < 1e9)) return bad(400, 'invalid', { locationId: 'invalid' });
    d.locationId = v;
  }
  if ('shopCode' in body) {
    if (typeof body.shopCode !== 'string') return bad(400, 'invalid', { shopCode: 'invalid' });
    d.shopCode = cleanText(body.shopCode, CODE_MAX);
  }
  return { d };
}
