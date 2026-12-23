// The admin menu, as data: seven entries, each with the screens (tabs) it holds. The side list shows only the entries; an area with several screens opens on its
// board (a bird's-eye view of all of them) and its screens are the row of buttons on top. Pure, so node --test can import it.
// The tab ids are the ones the API and roles.js already know ("summary", "drafts", "leads"...); only how they are grouped is new.
// A tab the role does not have is never drawn; a view or entry left with nothing disappears. All texts are DRAFTS until approved.

export const TAB_LABEL = {
  summary: 'Escritorio', inventory: 'Relojes', jewelry: 'Joyas y gemas', collectibles: 'Coleccionables', 'collectible-drafts': 'Coleccionables', drafts: 'Relojes', 'jewelry-drafts': 'Joyas', 'gem-drafts': 'Gemas', 'approve-all': 'Todas',
  content: 'Contenido', campaigns: 'Campañas', 'campaign-log': 'Resultados', pipeline: 'Próximamente', leads: 'Citas', consultas: 'Consultas', vip: 'Hunters', people: 'Perfiles', 'private-menu': 'Menú privado', 'sales-report': 'Ventas', todo: 'Por responder',
  'loyalty-summary': 'Resumen', 'loyalty-purchases': 'Compras', 'loyalty-points': 'Clientes y puntos', 'loyalty-cards': 'Lingotes', 'loyalty-wishlists': 'Listas de deseos', 'loyalty-reports': 'Reportes', 'loyalty-settings': 'Ajustes', 'loyalty-texts': 'Textos',
  'game-launches': 'Juegos', 'game-boards': 'Tablas por campaña',
};

// `about` is the one line under the page title: what the screen is for. DRAFTS until Julio approves them (usted, no invented data).
const ENTRIES = [
  { id: 'summary', label: 'Escritorio', icon: 'summary', views: [{ id: 'summary', label: 'Escritorio', about: 'Su tablero del día: lo que necesita atención, las ventas y el inventario.', tabs: ['summary'] }] },
  {
    id: 'inventory', label: 'Inventario', icon: 'inventory', views: [
      { id: 'inventory', label: 'Relojes', about: 'Todas las piezas: estado, precio, datos y fotos.', tabs: ['inventory'] },
      { id: 'jewelry', label: 'Joyas y gemas', about: 'Joyas y gemas sueltas del inventario.', tabs: ['jewelry'] },
      { id: 'collectibles', label: 'Coleccionables', about: 'Monedas, billetes y medallas: cada fila es una pieza física con su foto, su grado y su certificado.', tabs: ['collectibles'] },
      { id: 'approve', label: 'Por aprobar', about: 'Altas importadas que esperan su revisión antes de entrar al catálogo.', tabs: ['approve-all', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts'] }, // one queue: "Todas" first, then filtered by kind
      { id: 'sales-report', label: 'Ventas', about: 'Lo vendido semana por semana, el gasto en anuncios, el costo por venta y el ROAS.', tabs: ['sales-report'] },
      { id: 'private-menu', label: 'Menú privado', about: 'Las piezas y ofertas reservadas que solo ven los clientes invitados.', tabs: ['private-menu'] },
    ],
  },
  {
    id: 'clients', label: 'Clientes', icon: 'clients', views: [
      { id: 'todo', label: 'Por responder', about: 'Lo que espera una respuesta: citas, consultas, registros de campaña y solicitudes de Hunters.', tabs: ['todo'] },
      { id: 'leads', label: 'Citas', about: 'Solicitudes de cita por confirmar y próximas visitas.', tabs: ['leads'] },
      { id: 'consultas', label: 'Consultas', about: 'Lo que los clientes enviaron desde «Comparte tu pieza».', tabs: ['consultas'] },
      { id: 'people', label: 'Perfiles', about: 'Todos sus clientes en una lista y lo que hay de cada uno. Solo lectura.', tabs: ['people'] },
      { id: 'vip', label: 'Hunters', about: 'Lista de Hunters y sus invitaciones.', tabs: ['vip'] },
    ],
  },
  {
    id: 'campaigns', label: 'Campañas', icon: 'campaigns', views: [
      { id: 'campaigns', label: 'Campañas', about: 'Crear, preparar y poner en vivo las campañas, y ver sus registros.', tabs: ['campaigns'] },
      { id: 'campaign-log', label: 'Resultados', about: 'Cuánto vendió y cuánto costó cada campaña, y su retorno (ROAS). Solo el propietario ve el dinero.', tabs: ['campaign-log'] },
      { id: 'pipeline', label: 'Próximamente', about: 'Lo que viene, por fecha: campañas, catálogos por aprobar y avisos del equipo.', tabs: ['pipeline'] },
    ],
  },
  {
    id: 'loyalty', label: 'Lealtad', icon: 'loyalty', views: [
      { id: 'loyalty-summary', label: 'Resumen', about: 'Puntos, lingotes, descuentos en tienda y compras por aprobar, de un vistazo.', tabs: ['loyalty-summary'] },
      { id: 'loyalty-purchases', label: 'Compras', about: 'Registrar una compra en tienda; un propietario la aprueba y se suman los puntos.', tabs: ['loyalty-purchases'] },
      { id: 'loyalty-points', label: 'Clientes y puntos', about: 'El saldo, los movimientos, los lingotes y los descuentos de un cliente.', tabs: ['loyalty-points'] },
      { id: 'loyalty-cards', label: 'Lingotes', about: 'Validar un lingote o un descuento con su código y registrar su uso en tienda.', tabs: ['loyalty-cards'] },
      { id: 'loyalty-wishlists', label: 'Listas', about: 'Las listas de deseos que crearon los clientes: cuánto llevan y quién aportó.', tabs: ['loyalty-wishlists'] },
      { id: 'loyalty-reports', label: 'Reportes', about: 'Puntos, lingotes, aportes y jugadores semana por semana, y cuándo recibió puntos cada cliente.', tabs: ['loyalty-reports'] },
      { id: 'loyalty-settings', label: 'Ajustes', about: 'Cuánto vale un punto, el multiplicador de campaña, la vigencia, los niveles y los descuentos canjeables.', tabs: ['loyalty-settings'] },
      { id: 'loyalty-texts', label: 'Textos', about: 'Los textos que ven los clientes al regalar un lingote y en las listas de deseos, y el WhatsApp de la tienda.', tabs: ['loyalty-texts'] },
    ],
  },
  {
    id: 'game', label: 'Arcade', icon: 'game', views: [
      { id: 'game-launches', label: 'Juegos', title: 'Arcade', about: 'Los juegos de la tienda. Lance uno en una campaña y retírelo cuando la campaña termine.', tabs: ['game-launches'] },
      { id: 'game-boards', label: 'Tablas por campaña', about: 'Los 10 mejores de cada campaña. Quedan guardadas aunque el juego ya se haya retirado.', tabs: ['game-boards'] },
    ],
  },
  { id: 'content', label: 'Contenido', icon: 'content', views: [{ id: 'content', label: 'Contenido', about: 'Los textos del sitio, en español e inglés.', tabs: ['content'] }] },
];
// The areas that open on a board. Lealtad already opens on its own "Resumen"; Escritorio and Contenido are one screen.
const BOARDS = {
  inventory: 'Todo el inventario de un vistazo: cada caja abre su pantalla.',
  clients: 'Todo lo de sus clientes de un vistazo: cada caja abre su pantalla.',
  campaigns: 'Sus campañas, sus resultados y lo que viene, de un vistazo.',
  game: 'Los juegos y sus tablas de un vistazo.',
};
const withBoard = (e) => (BOARDS[e.id] && e.views.length > 1
  ? { ...e, views: [{ id: `${e.id}-board`, label: 'Resumen', title: e.label, about: BOARDS[e.id], tabs: [`board-${e.id}`] }, ...e.views] }
  : e);
const RETIRED = new Set(['photos']); // the "Fotos" pointer tab: photos are changed inside Inventario > Editar

/** The menu for the tabs a role has: [{ id, label, icon, views: [{ id, label, tabs }] }]. A tab no entry names lands in "Otros", so nothing is hidden by mistake. */
export function buildNav(tabs) {
  const have = new Set(tabs);
  // "Todas" is not a tab of the API: it is the three queues read together, so it exists when a role has at least two of them.
  if (['drafts', 'jewelry-drafts', 'gem-drafts'].filter((t) => have.has(t)).length >= 2) have.add('approve-all');
  const named = new Set(ENTRIES.flatMap((e) => e.views.flatMap((v) => v.tabs)));
  const nav = ENTRIES.map((e) => ({
    ...e,
    views: e.views.map((v) => ({ ...v, tabs: v.tabs.filter((t) => have.has(t)) })).filter((v) => v.tabs.length),
  })).filter((e) => e.views.length).map(withBoard);
  const other = tabs.filter((t) => !named.has(t) && !RETIRED.has(t));
  if (other.length) nav.push({ id: 'other', label: 'Otros', icon: 'other', views: other.map((t) => ({ id: t, label: TAB_LABEL[t] || t, tabs: [t] })) });
  return nav;
}

// Phone (under 960 px): the bottom bar holds the four sections Julio named, in his order, and every other one opens from "Menú" (☰).
// A role without one of the four gets a shorter bar: nothing else is moved up into its place.
const PHONE_BAR = ['summary', 'campaigns', 'inventory', 'clients'];

/** The same entries as the side menu, split for the phone: { bar, more }. */
export function phoneNav(nav) {
  return { bar: PHONE_BAR.map((id) => nav.find((e) => e.id === id)).filter(Boolean), more: nav.filter((e) => !PHONE_BAR.includes(e.id)) };
}

/** Where a tab lives: { entry, view } or null. */
export function locate(nav, tab) {
  for (const entry of nav) for (const view of entry.views) if (view.tabs.includes(tab)) return { entry, view };
  return null;
}

/** What the page header shows for a tab: { title, about }. A tab no view names still gets its label and no line. */
export function pageHead(nav, tab) {
  const at = locate(nav, tab);
  if (!at) return { title: TAB_LABEL[tab] || tab, about: '' };
  return { title: at.view.title || at.view.label, about: at.view.about || '' };
}

/** The first tab to open for a view. */
export const firstTab = (view) => view.tabs[0];

/** Counts for the badges, from /admin/api/summary (blocks a role may not read are simply absent). Zero is not shown. */
export function badgeCounts(summary) {
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const approve = { drafts: n(summary?.drafts?.pending), 'jewelry-drafts': n(summary?.jewelryDrafts?.pending), 'gem-drafts': n(summary?.jewelryDrafts?.gems) }; // the API sends the gems next to the jewelry: { jewelryDrafts: { pending, gems } }
  const queue = approve.drafts + approve['jewelry-drafts'] + approve['gem-drafts'];
  approve['approve-all'] = queue; // "Todas" reads the three older queues; the collectibles queue has its own tab and its own count
  approve['collectible-drafts'] = n(summary?.collectibleDrafts?.pending);
  return { approve, entries: { inventory: queue + approve['collectible-drafts'], clients: n(summary?.purchases?.requested) + n(summary?.consultas?.new) } };
}
