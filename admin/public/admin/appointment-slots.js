// The hours an appointment can be written down by the team, as data. No DOM, so the Worker and node --test import it too.
// The shop's hours, the hour-long slots and the 2 confirmed places are the same as the public page (src/lib/appointment-logic.ts);
// admin/test/appointments.test.mjs fails if the two drift. The team needs no notice period and may look further ahead than the site.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PANAMA_OFFSET = 5 * HOUR; // UTC-5, no daylight saving

export const SHOP_HOURS = { 0: null, 1: [10, 17], 2: [10, 17], 3: [10, 17], 4: [10, 17], 5: [10, 17], 6: [10, 15] }; // 0 = Sunday
export const CLOSED_DAYS = ['12-25']; // "MM-DD": no appointments that day, like the public page
export const SLOT_CAPACITY = 2; // confirmed appointments per slot
export const STAFF_HORIZON_DAYS = 90;

/** How the person agreed to leave their details (Ley 81 de 2019) when the team writes the appointment down. Spanish DRAFTS. */
export const CONSENT_WAYS = { local: 'En el local', whatsapp: 'Por WhatsApp', llamada: 'Por llamada', correo: 'Por correo' };
const STAFF_PREFIX = 'equipo:'; // stored in consent_version, where a request from the site has the version of the text it accepted
export const staffConsent = (way) => `${STAFF_PREFIX}${way}`;
export const isStaffConsent = (version) => String(version || '').startsWith(STAFF_PREFIX);
export const staffConsentLabel = (version) => (isStaffConsent(version) ? CONSENT_WAYS[version.slice(STAFF_PREFIX.length)] ?? '' : '');

/** The slot starts (unix ms) of one Panama day (`key` as panamaDay counts) that are still ahead and inside the horizon. */
export function daySlots(key, { now }) {
  const date = new Date(key * DAY);
  const hours = SHOP_HOURS[date.getUTCDay()];
  if (!hours || CLOSED_DAYS.includes(date.toISOString().slice(5, 10))) return [];
  const out = [];
  for (let h = hours[0]; h < hours[1]; h++) {
    const start = key * DAY + PANAMA_OFFSET + h * HOUR;
    if (start > now && start < now + STAFF_HORIZON_DAYS * DAY) out.push(start);
  }
  return out;
}

/** True when `slot` is one of the hours the team may write down right now. */
export const isStaffSlot = (slot, now) => Number.isInteger(slot) && daySlots(Math.floor((slot - PANAMA_OFFSET) / DAY), { now }).includes(slot);

/** The day's hours with how many confirmed places are left: [{ start, free }]. `appointments` are the rows of Citas. */
export function slotsWithRoom(key, { now, appointments = [] }) {
  const taken = new Map();
  for (const a of appointments) if (a.status === 'confirmed') taken.set(a.slotStart, (taken.get(a.slotStart) ?? 0) + 1);
  return daySlots(key, { now }).map((start) => ({ start, free: Math.max(0, SLOT_CAPACITY - (taken.get(start) ?? 0)) }));
}
