// Panama has no daylight saving time: UTC-5 all year. A time typed in the admin ("2026-11-27T00:00") means that clock time
// there. Shared by the Worker (campaign validation) and the browser (date fields), so they cannot disagree.
export function panamaToMs(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(String(local || '').trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, h + 5, mi);
  const back = new Date(ms - 5 * 3600_000);
  // Reject 2026-02-31 and friends: the date must survive a round trip.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || back.getUTCHours() !== h) return null;
  return ms;
}
export const msToPanama = (ms) => (ms == null ? '' : new Date(ms - 5 * 3600_000).toISOString().slice(0, 16));
