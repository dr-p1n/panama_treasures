// Admin roles (who may do what). Pure functions, so the rules are tested without a server.
//   owner  = Propietario: everything, including users
//   editor = Editor: inventory, copy, campaign pages and photos; never leads, never users
//   sales  = Ventas: inventory (Sold / Reserved / price) and leads; never copy, never photos, never users
// Deny by default: a route that is not listed here needs an owner.
export const ROLES = ['owner', 'editor', 'sales'];
export const ROLE_LABEL = { owner: 'Propietario', editor: 'Editor', sales: 'Ventas' };

export const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,}$/;
export const normEmail = (v) => String(v || '').trim().toLowerCase();

/** OWNER_EMAILS secret: comma, semicolon or space separated. These are owners whatever the table says. */
export function parseOwnerEmails(raw) {
  return new Set(String(raw || '').split(/[\s,;]+/).map(normEmail).filter((e) => EMAIL_RE.test(e)));
}

const ALL = ['owner', 'editor', 'sales'];
// Areas by path segment: `/admin/api/<area>` and everything under it. First match wins.
const AREAS = [
  ['users', ['owner']],
  ['clients', ALL],     // Clientes > Por responder: one read, each block filtered by role in the handler
  ['people', ALL],      // Clientes > Perfiles (read-only): the handler sends each block only to the roles that may open its own screen
  ['summary', ALL],     // the landing screen; each block inside is filtered by role in the handler
  ['inventory', ALL],   // Sold/Reserved from a phone is the point; field-level limits arrive with the editor
  ['jewelry', ALL],     // the second catalog: same split as inventory (sales: status, price, box, certificate; owner and editor: the rest)
  ['publish', ALL],
  ['storage', ALL],     // where a piece is kept and its shop code, any inventory (the handler limits the code to owner and editor)
  ['locations', ALL],   // the list of places: everyone reads it; changing it is owner and editor (below)
  ['content', ['owner', 'editor']],
  // Campaign measurement: spend, income and ROAS are money, so owner only. The editor builds the campaign pages and never sees them.
  ['campaign-results', ['owner']],
  ['sales-report', ['owner']], // what was sold week by week, what was spent on ads, cost per sale and ROAS: money numbers, owner only
  ['campaign-spend', ['owner']],
  ['sales/buyers', ['owner', 'sales']], // the people who bought (name, WhatsApp): personal data, so the ones who meet the client; an editor does not read them
  ['sales', ALL], // the sale of a piece just marked Sold: its price and campaign, confirmed by whoever marked it (the owner can change it later)
  ['campaigns', ['owner', 'editor']],
  ['collectibles', ALL], // the third catalog: same split as inventory (sales: status and price; owner and editor: the rest)
  ['collectible-drafts/approve', ['owner']], // the collectibles queue: same rules as the other queues
  ['collectible-drafts/reject', ['owner']],
  ['collectible-drafts', ['owner', 'editor']],
  ['jewelry-drafts/approve', ['owner']], // the jewelry queue (second catalog): same rules as the watch queue below
  ['jewelry-drafts/reject', ['owner']],
  ['jewelry-drafts', ['owner', 'editor']],
  ['drafts/approve', ['owner']], // only an owner lets a piece into the catalog
  ['drafts/reject', ['owner']],
  ['drafts', ['owner', 'editor']], // the approval queue: editors submit and withdraw their own, owners decide
  ['brands', ['owner', 'editor']], // how the site spells each brand (Relojes > Nombres de marcas): copy of the public site, so not for sales
  ['photos', ['owner', 'editor']],
  ['upload', ['owner', 'editor']],
  ['leads', ['owner', 'sales']],
  ['consultas', ['owner', 'sales']], // "Comparte tu pieza": a name and a contact, so the same people who meet the client
  ['pipeline', ['owner', 'editor']], // Próximamente: the team's calendar of what is coming up (videos, catalogs); read-only for campaigns and the queue
  // Lealtad (3.0). First match wins: the owner-only actions come before the area. The team loads purchases and uses certificates at the counter; an owner decides and sets the rules.
  ['loyalty/purchases/approve', ['owner']],
  ['loyalty/purchases/reject', ['owner']],
  ['loyalty/adjust', ['owner']],
  ['loyalty/cards/void', ['owner']],
  ['loyalty/cards/offsite', ['owner']], // a lingote charged outside the site is money created by hand
  ['loyalty/reports', ['owner']], // numbers per week and the customers who received points (names and e-mails): read-only, owner
  ['loyalty/wishlists', ['owner']], // the lists customers made (their names and contributions): read-only, owner
  ['loyalty/payments-review', ['owner']], // online payments to look at (customers' names, e-mails and amounts): read-only, owner
  ['loyalty/settings', ['owner']],
  ['loyalty/rewards', ['owner']],
  ['loyalty', ALL],
  // Arcade (3.0): everyone with the boards tab reads them; an owner launches and removes games, edits skins, discards a run and marks the prize.
  ['game/games', ['owner']],
  ['game/launch', ['owner']],
  ['game/themes', ['owner']],
  ['game/award', ['owner']],
  ['game/prize-gift', ['owner']],
  ['game/runs/discard', ['owner']],
  ['game', ALL],
  ['vip', ['owner', 'editor']], // invites and the private menu (the API is one: the screens are VIP in Clientes and Menú privado in Inventario); the people who curate the site, not the floor staff
];

/** Roles allowed for an admin API call. Unknown routes need an owner (deny by default). */
export function allowedRoles(method, path) {
  const p = String(path || '');
  if (p.includes('..') || p.includes('//')) return ['owner']; // never a real route
  if (p === '/admin/api/me') return ALL;
  if (method === 'DELETE' && /^\/admin\/api\/(inventory|jewelry|collectibles)\/[^/]+$/.test(p)) return ['owner']; // deleting a piece that never reached the site: owners only
  if (method !== 'GET' && method !== 'HEAD' && /^\/admin\/api\/locations(\/|$)/.test(p)) return ['owner', 'editor'];
  for (const [area, roles] of AREAS) {
    const base = `/admin/api/${area}`;
    if (p === base || p.startsWith(`${base}/`)) return roles;
  }
  return ['owner'];
}

export const can = (role, method, path) => allowedRoles(method, path).includes(role);

/** Which tabs a role sees (the API enforces the same rules; this only decides what to draw). */
export function tabsFor(role) {
  if (role === 'sales') return ['summary', 'inventory', 'jewelry', 'collectibles', 'todo', 'people', 'leads', 'consultas', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'game-boards'];
  if (role === 'editor') return ['summary', 'inventory', 'jewelry', 'collectibles', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'pipeline', 'todo', 'people', 'vip', 'private-menu', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'game-boards'];
  if (role === 'owner') return ['summary', 'inventory', 'jewelry', 'collectibles', 'sales-report', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'campaign-log', 'pipeline', 'todo', 'people', 'leads', 'consultas', 'vip', 'private-menu', 'loyalty-summary', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'loyalty-wishlists', 'loyalty-reports', 'loyalty-settings', 'loyalty-texts', 'game-launches', 'game-boards']; // no Usuarios screen: people are added in admin_users / OWNER_EMAILS
  return [];
}
