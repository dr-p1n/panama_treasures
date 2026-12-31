// Clientes > Perfiles, pure: how records of the three lists (Mi Bóveda accounts, VIP clients, buyers) are related. Read-only on purpose:
// a match by WhatsApp or e-mail is only PROPOSED. Nothing is merged and no link is ever written.
import { can } from './roles.js';
import { phoneDigits } from '../../../src/lib/vip-signup-logic.ts';

export const SOURCES = ['cuenta', 'vip', 'comprador'];

/** What a role may read in a profile. Each block asks roles.js about the screen that already shows that data, so the rules cannot drift. */
export function blocksFor(role) {
  const may = (area) => can(role, 'GET', `/admin/api/${area}`);
  return { loyalty: may('loyalty'), wishlists: may('loyalty/wishlists'), vip: may('vip'), buyers: may('sales/buyers'), appointments: may('leads'), consultas: may('consultas') };
}
export const sourcesFor = (blocks) => [blocks.loyalty && 'cuenta', blocks.vip && 'vip', blocks.buyers && 'comprador'].filter(Boolean);

export const phoneKey = (v) => phoneDigits(String(v ?? ''));
export const emailKey = (v) => { const e = String(v ?? '').trim().toLowerCase(); return e.includes('@') ? e : ''; };

/** The WhatsApp and e-mail of one free-text contact (consultas). */
export const contactKeys = (contact) => (String(contact ?? '').includes('@') ? { email: emailKey(contact), phone: '' } : { email: '', phone: phoneKey(contact) });

/** How `b` relates to `a`: '' (not at all), 'whatsapp', 'correo' or 'whatsapp y correo'. */
export function matchBy(a, b) {
  const pa = phoneKey(a.whatsapp); const ea = emailKey(a.email);
  return [pa && pa === phoneKey(b.whatsapp) && 'whatsapp', ea && ea === emailKey(b.email) && 'correo'].filter(Boolean).join(' y ');
}

/** A link somebody already recorded: a buyer or an account that points at a VIP client. */
export function linked(a, b) {
  const [vip, other] = a.source === 'vip' ? [a, b] : [b, a];
  return vip.source === 'vip' && other.source !== 'vip' && other.vipClientId === vip.id;
}

/** The records related to `person`, direct matches only (no chains, which would join strangers who share a number with a relative). */
export function related(person, all) {
  return all
    .filter((r) => !(r.source === person.source && r.id === person.id))
    .map((r) => ({ ...r, via: linked(person, r) ? 'vinculado' : matchBy(person, r) }))
    .filter((r) => r.via);
}

/** For the list: each person with how many other records look like theirs. */
export function withMatches(people) {
  const index = new Map();
  const keys = (p) => [phoneKey(p.whatsapp) && `t:${phoneKey(p.whatsapp)}`, emailKey(p.email) && `e:${emailKey(p.email)}`,
    p.source === 'vip' ? `v:${p.id}` : p.vipClientId ? `v:${p.vipClientId}` : ''].filter(Boolean);
  for (const p of people) for (const k of keys(p)) index.set(k, [...(index.get(k) ?? []), p]);
  return people.map((p) => ({ ...p, matches: related(p, [...new Set(keys(p).flatMap((k) => index.get(k)))]).length }));
}
