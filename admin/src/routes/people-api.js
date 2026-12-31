// Clientes > Perfiles: the one list of customers and the read-only profile. roles.js lets every role in; WHAT each role receives is decided
// here, block by block and before any matching, so a role never learns that somebody is in a list it cannot open.
// Returns null when the path is not one of its, so api.js keeps matching.
import { SOURCES, blocksFor, contactKeys, emailKey, matchBy, phoneKey, related, sourcesFor, withMatches } from '../lib/people.js';
import * as q from '../lib/people-db.js';
import { getClientRow } from '../lib/admin-db.js';
import { listCustomerCards, listCustomerDiscounts } from '../lib/loyalty-db.js';
import { presentCard, presentDiscount } from '../lib/loyalty.js';
import { presentInvite } from '../lib/vip.js';
import { fail, json } from './api.js';

const slim = ({ source, id, name, whatsapp, email, via }) => ({ source, id, name, whatsapp, email, via });

async function accountBlock(env, rec, blocks, now) {
  const [bal, cards, discounts, purchases, lists, given] = await Promise.all([
    q.balanceRow(env.DB, rec.id), listCustomerCards(env.DB, rec.id, now), listCustomerDiscounts(env.DB, rec.id), q.customerStorePurchases(env.DB, rec.id),
    blocks.wishlists ? q.customerWishlists(env.DB, rec.id) : null, blocks.wishlists ? q.customerContributions(env.DB, rec.id) : null,
  ]);
  return {
    id: rec.id, via: rec.via, balance: Number(bal?.balance ?? 0), earned: Number(bal?.earned_total ?? 0),
    cards: cards.map((r) => presentCard(r, now)), discounts: discounts.map((r) => presentDiscount(r, now)),
    purchases: purchases.map((p) => ({ id: p.id, amountCents: p.amount_cents, note: p.note, status: p.status, at: p.submitted_at })),
    ...(blocks.wishlists ? {
      wishlists: lists.map((w) => ({ id: w.id, title: w.title, status: w.status, goalCents: w.goal_cents, receivedCents: Number(w.received_cents), at: w.created_at })),
      contributions: given.map((c) => ({ id: c.id, list: c.title, amountCents: c.amount_cents, status: c.status, at: c.created_at })),
    } : {}),
  };
}

async function vipBlock(env, rec, now) {
  const [c, purchases, invites] = await Promise.all([getClientRow(env.DB, rec.id), q.clientPurchases(env.DB, rec.id), q.clientInvites(env.DB, rec.id)]);
  return {
    id: rec.id, via: rec.via, interests: c.interests ? c.interests.split(',') : [], notes: c.notes, consentNote: c.consent_note, consentOn: c.consent_on ?? null,
    emailConsentOn: c.email_consent_on ?? null, emailOptOutAt: c.email_optout_at ?? null,
    purchases: purchases.map((p) => ({ id: p.id, description: p.description, boughtOn: p.bought_on ?? null })),
    invites: invites.map((r) => { const { id, state, createdAt, expiresAt, uses, lastSeenAt } = presentInvite(r, now); return { id, state, createdAt, expiresAt, uses, lastSeenAt }; }),
  };
}

const buyerBlock = async (env, rec) => ({ id: rec.id, via: rec.via, pieces: (await q.buyerPieces(env.DB, rec.id)).map((p) => ({ itemId: p.item_id, title: p.title, soldAt: p.sold_at })) });

async function profile(env, user, source, id) {
  const blocks = blocksFor(user.role);
  const sources = sourcesFor(blocks);
  if (!sources.includes(source)) return fail(403, 'forbidden_role');
  const people = await q.listPeople(env.DB, sources);
  const person = people.find((p) => p.source === source && p.id === id);
  if (!person) return fail(404, 'not_found');
  const records = [{ ...person, via: '' }, ...related(person, people)];
  const now = Date.now();
  const of = (s, fn) => Promise.all(records.filter((r) => r.source === s).map(fn));
  const [accounts, vip, buyers] = await Promise.all([
    of('cuenta', (r) => accountBlock(env, r, blocks, now)), of('vip', (r) => vipBlock(env, r, now)), of('comprador', (r) => buyerBlock(env, r)),
  ]);

  // Appointments and consultas are matched against this record only: the same "proposed" rule.
  const viaContact = (row) => {
    const via = matchBy(person, { whatsapp: row.whatsapp, email: row.email });
    return via ? { ...row, via } : null;
  };
  const appointments = blocks.appointments
    ? (await q.allAppointments(env.DB)).map(viaContact).filter(Boolean)
      .map((a) => ({ id: a.id, via: a.via, kind: a.kind, piece: a.piece, slotStart: a.slot_start, name: a.name, status: a.status }))
    : undefined;
  const consultas = blocks.consultas
    ? (await q.allConsultas(env.DB)).map((c) => { const k = contactKeys(c.contact); return viaContact({ ...c, whatsapp: k.phone, email: k.email }); }).filter(Boolean)
      .map((c) => ({ id: c.id, via: c.via, product: c.product, material: c.material, name: c.name, status: c.status, at: c.created_at }))
    : undefined;

  return json({ person: slim({ ...person, via: '' }), records: records.map(slim), blocks, accounts, vip, buyers, appointments, consultas });
}

export async function handlePeople(request, env, user, path) {
  if (path !== '/admin/api/people' && !path.startsWith('/admin/api/people/')) return null;
  if (request.method !== 'GET') return fail(405, 'method_not_allowed');
  if (path === '/admin/api/people') {
    const sources = sourcesFor(blocksFor(user.role));
    const people = withMatches(await q.listPeople(env.DB, sources))
      .sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email), 'es'));
    return json({ sources, people: people.map((p) => ({ ...slim(p), via: undefined, matches: p.matches })) });
  }
  const m = path.match(/^\/admin\/api\/people\/([a-z]+)\/(\d{1,12})$/);
  return m && SOURCES.includes(m[1]) ? profile(env, user, m[1], Number(m[2])) : fail(404, 'not_found');
}
