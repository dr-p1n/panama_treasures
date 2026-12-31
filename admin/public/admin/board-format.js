// The area boards (Inventario, Clientes, Campañas, Arcade): one box per screen of the area, each with a few figures read from the data that screen
// already reads. No DOM, so node --test can import it. All texts are Spanish DRAFTS until approved.
import { PHASE_LABEL } from './campaigns-format.js';
import { roasText as logRoas, usd as logUsd } from './campaign-log-format.js';
import { roasText, usd } from './sales-report-format.js';
import { group, toEntries } from './pipeline-format.js';

const n = (v) => (Number.isFinite(v) ? v : 0);
const list = (v) => (Array.isArray(v) ? v : []);
const stock = (s) => ({ rows: [['Disponibles', n(s?.available)], ['Reservados', n(s?.reserved)], ['Vendidos', n(s?.sold)]] });
const byStatus = (items) => items.reduce((t, i) => ({ ...t, [i.status]: n(t[i.status]) + 1 }), {});
const some = (rows, empty) => (rows.length ? { rows } : { rows, note: empty });

/** area → the screens shown as boxes, most urgent first. The area's other screens are one line each under them. */
export const FIRST = {
  inventory: ['approve', 'inventory', 'sales-report'],
  clients: ['todo', 'leads', 'consultas'],
  campaigns: ['campaigns', 'campaign-log', 'pipeline'],
  game: ['game-launches', 'game-boards'],
};

/** view id → { url (under /admin/api/), read(data) → { rows: [[label, value]], note? } } */
export const BOXES = {
  inventory: { url: 'summary', read: (d) => stock(d.inventory) },
  jewelry: { url: 'summary', read: (d) => stock(d.jewelry) },
  collectibles: { url: 'collectibles', read: (d) => stock(byStatus(list(d.items))) },
  approve: {
    url: 'summary',
    read: (d) => some([['Relojes', n(d.drafts?.pending)], ['Joyas', n(d.jewelryDrafts?.pending)], ['Gemas', n(d.jewelryDrafts?.gems)], ['Coleccionables', n(d.collectibleDrafts?.pending)]].filter(([, v]) => v > 0), 'Nada espera aprobación.'),
  },
  'sales-report': {
    url: 'summary',
    read: (d) => (d.sales ? { note: 'Últimas 4 semanas', rows: [['Piezas', n(d.sales.last4.pieces)], ['Vendido', usd(d.sales.last4.totalUsd)], ['ROAS', roasText(d.sales.last4.roas)]] } : { rows: [] }),
  },
  'private-menu': {
    url: 'vip',
    read: (d) => {
      const on = list(d.entries).filter((e) => e.active);
      return { rows: [['Piezas a la vista', on.filter((e) => e.kind === 'piece').length], ['Ofertas a la vista', on.filter((e) => e.kind === 'offer').length]] };
    },
  },
  todo: {
    url: 'clients/todo',
    read: (d) => some([['Citas', d.appointments?.waiting], ['Consultas', d.consultas?.waiting], ['Registros de campaña', d.registrations?.waiting], ['Solicitudes de Hunters', d.vip?.requests?.waiting]].filter(([, v]) => Number.isFinite(v)), 'Nada espera respuesta.'),
  },
  leads: { url: 'leads/appointments', read: (d) => ({ rows: [['Por confirmar', n(d.counts?.requested)], ['Confirmadas', n(d.counts?.confirmed)], ['Realizadas', n(d.counts?.done)]] }) },
  consultas: { url: 'consultas', read: (d) => ({ rows: [['Nuevas', n(d.counts?.new)], ['Contactadas', n(d.counts?.contacted)], ['Cerradas', n(d.counts?.closed)]] }) },
  people: { url: 'people', read: (d) => ({ rows: [['Registros', list(d.people).length]] }) },
  vip: {
    url: 'vip',
    read: (d) => ({ rows: [['Clientes', list(d.clients).length], ['Invitaciones activas', list(d.invites).filter((i) => i.state === 'active').length]] }),
  },
  campaigns: { url: 'campaigns', read: (d) => some(list(d.campaigns).slice(0, 4).map((c) => [c.titleEs || c.titleEn || c.slug, PHASE_LABEL[c.phase] || c.phase]), 'Todavía no hay campañas.') },
  'campaign-log': {
    url: 'campaign-results',
    read: (d) => ({ rows: [['Ventas', n(d.totals?.sales)], ['Vendido', logUsd(d.totals?.revenueUsd)], ['Gasto', logUsd(d.totals?.spendUsd)], ['ROAS', logRoas(d.totals?.roas, d.totals?.roasState)]] }),
  },
  pipeline: {
    url: 'pipeline',
    read: (d) => some(group(toEntries(d), d.today).filter((g) => g.id !== 'done').flatMap((g) => g.entries.map((e) => [e.title, g.label])).slice(0, 4), 'No hay nada anotado.'),
  },
  'game-launches': { url: 'game/games', read: (d) => some(list(d.games).map((g) => [g.name, g.live ? 'Lanzado' : 'Sin lanzar']), 'No hay juegos.') },
  'game-boards': { url: 'game/boards', read: (d) => some(list(d.launches).slice(0, 4).map((l) => [l.gameName, l.campaignTitle]), 'Todavía no hay tablas.') },
};
