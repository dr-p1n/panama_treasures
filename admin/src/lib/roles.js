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
  ['summary', ALL],     // the landing screen; each block inside is filtered by role in the handler
  ['inventory', ALL],   // Sold/Reserved from a phone is the point; field-level limits arrive with the editor
  ['jewelry', ALL],     // the second catalog: same split as inventory (sales: status, price, box, certificate; owner and editor: the rest)
  ['collectibles', ALL], // the third catalog: same split as inventory and jewelry
  ['publish', ALL],
  ['content', ['owner', 'editor']],
  // Campaign measurement: spend, income and ROAS are money, so owner only. The editor builds the campaign pages and never sees them.
  ['campaign-results', ['owner']],
  ['campaign-spend', ['owner']],
  ['sales', ALL], // the sale of a piece just marked Sold: its price and campaign, confirmed by whoever marked it (the owner can change it later)
  ['campaigns', ['owner', 'editor']],
  ['jewelry-drafts/approve', ['owner']], // the jewelry queue (second catalog): same rules as the watch queue below
  ['jewelry-drafts/reject', ['owner']],
  ['jewelry-drafts', ['owner', 'editor']],
  ['collectible-drafts/approve', ['owner']], // the collectibles queue (third catalog): same rules
  ['collectible-drafts/reject', ['owner']],
  ['collectible-drafts', ['owner', 'editor']],
  ['drafts/approve', ['owner']], // only an owner lets a piece into the catalog
  ['drafts/reject', ['owner']],
  ['drafts', ['owner', 'editor']], // the approval queue: editors submit and withdraw their own, owners decide
  ['photos', ['owner', 'editor']],
  ['upload', ['owner', 'editor']],
  ['leads', ['owner', 'sales']],
  ['consultas', ['owner', 'sales']], // "Comparte tu pieza": a name and a contact, so the same people who meet the client
  ['pipeline', ['owner', 'editor']], // Próximamente: the team's calendar of what is coming up (videos, catalogs); read-only for campaigns and the queue
  ['vip', ['owner', 'editor']], // invites and the private menu (the API is one: the screens are VIP in Clientes and Menú privado in Inventario); the people who curate the site, not the floor staff
];

/** Roles allowed for an admin API call. Unknown routes need an owner (deny by default). */
export function allowedRoles(method, path) {
  const p = String(path || '');
  if (p.includes('..') || p.includes('//')) return ['owner']; // never a real route
  if (p === '/admin/api/me') return ALL;
  if (method === 'DELETE' && /^\/admin\/api\/(inventory|jewelry|collectibles)\/[^/]+$/.test(p)) return ['owner']; // deleting a piece that never reached the site: owners only
  for (const [area, roles] of AREAS) {
    const base = `/admin/api/${area}`;
    if (p === base || p.startsWith(`${base}/`)) return roles;
  }
  return ['owner'];
}

export const can = (role, method, path) => allowedRoles(method, path).includes(role);

/** Which tabs a role sees (the API enforces the same rules; this only decides what to draw). */
export function tabsFor(role) {
  if (role === 'sales') return ['summary', 'inventory', 'jewelry', 'collectibles', 'todo', 'leads', 'consultas'];
  if (role === 'editor') return ['summary', 'inventory', 'jewelry', 'collectibles', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'pipeline', 'todo', 'vip', 'private-menu'];
  if (role === 'owner') return ['summary', 'inventory', 'jewelry', 'collectibles', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'campaign-log', 'pipeline', 'todo', 'leads', 'consultas', 'vip', 'private-menu']; // no Usuarios screen: people are added in admin_users / OWNER_EMAILS
  return [];
}
