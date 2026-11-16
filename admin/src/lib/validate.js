// Plain-text validation helpers for the admin API: strip tags, cap lengths, allow-list values.
/** Strip tags and control characters (newlines and tabs stay), trim, cap. */
export const cleanText = (v, max) =>
  String(v ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);

export const oneOf = (v, list) => (list.includes(v) ? v : null);

/** A whole number inside [min, max] from a number or a digit string; null otherwise. */
export function intIn(v, min, max) {
  if (typeof v === 'string' && /^\d{1,12}$/.test(v.trim())) v = Number(v.trim());
  return Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** true/false from a real boolean or 0/1; undefined when it is not one. */
export const toBool = (v) => (v === true || v === 1 ? true : v === false || v === 0 ? false : undefined);
