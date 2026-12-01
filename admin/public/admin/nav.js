// The admin menu, as data: five entries, each with the screens (tabs) it holds. Pure, so node --test can import it.
// The tab ids are the ones the API and roles.js already know ("summary", "drafts", "leads"...); only how they are grouped is new.
// A tab the role does not have is never drawn; a view or entry left with nothing disappears. All texts are DRAFTS until approved.

export const TAB_LABEL = {
  summary: 'Resumen', inventory: 'Relojes', jewelry: 'Joyas y gemas', drafts: 'Relojes', 'jewelry-drafts': 'Joyas', 'gem-drafts': 'Gemas',
  content: 'Contenido', campaigns: 'Campañas', pipeline: 'Próximamente', leads: 'Citas', consultas: 'Consultas', vip: 'VIP', todo: 'Por responder',
};

const ENTRIES = [
  { id: 'summary', label: 'Resumen', icon: 'summary', views: [{ id: 'summary', label: 'Resumen', tabs: ['summary'] }] },
  {
    id: 'inventory', label: 'Inventario', icon: 'inventory', views: [
      { id: 'inventory', label: 'Relojes', tabs: ['inventory'] },
      { id: 'jewelry', label: 'Joyas y gemas', tabs: ['jewelry'] },
      { id: 'approve', label: 'Por aprobar', tabs: ['drafts', 'jewelry-drafts', 'gem-drafts'] }, // one queue, filtered by kind
    ],
  },
  { id: 'clients', label: 'Clientes', icon: 'clients', views: [{ id: 'todo', label: 'Por responder', tabs: ['todo'] }, { id: 'leads', label: 'Citas', tabs: ['leads'] }, { id: 'consultas', label: 'Consultas', tabs: ['consultas'] }, { id: 'vip', label: 'VIP', tabs: ['vip'] }] },
  { id: 'campaigns', label: 'Campañas', icon: 'campaigns', views: [{ id: 'campaigns', label: 'Campañas', tabs: ['campaigns'] }, { id: 'pipeline', label: 'Próximamente', tabs: ['pipeline'] }] },
  { id: 'content', label: 'Contenido', icon: 'content', views: [{ id: 'content', label: 'Contenido', tabs: ['content'] }] },
];
const RETIRED = new Set(['photos']); // the "Fotos" pointer tab: photos are changed inside Inventario > Editar

/** The menu for the tabs a role has: [{ id, label, icon, views: [{ id, label, tabs }] }]. A tab no entry names lands in "Otros", so nothing is hidden by mistake. */
export function buildNav(tabs) {
  const have = new Set(tabs);
  const named = new Set(ENTRIES.flatMap((e) => e.views.flatMap((v) => v.tabs)));
  const nav = ENTRIES.map((e) => ({
    ...e,
    views: e.views.map((v) => ({ ...v, tabs: v.tabs.filter((t) => have.has(t)) })).filter((v) => v.tabs.length),
  })).filter((e) => e.views.length);
  const other = tabs.filter((t) => !named.has(t) && !RETIRED.has(t));
  if (other.length) nav.push({ id: 'other', label: 'Otros', icon: 'other', views: other.map((t) => ({ id: t, label: TAB_LABEL[t] || t, tabs: [t] })) });
  return nav;
}

/** Where a tab lives: { entry, view } or null. */
export function locate(nav, tab) {
  for (const entry of nav) for (const view of entry.views) if (view.tabs.includes(tab)) return { entry, view };
  return null;
}

/** The first tab to open for a view. */
export const firstTab = (view) => view.tabs[0];

/** Counts for the badges, from /admin/api/summary (blocks a role may not read are simply absent). Zero is not shown. */
export function badgeCounts(summary) {
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const approve = { drafts: n(summary?.drafts?.pending), 'jewelry-drafts': n(summary?.jewelryDrafts?.pending), 'gem-drafts': n(summary?.gemDrafts?.pending) };
  const queue = approve.drafts + approve['jewelry-drafts'] + approve['gem-drafts'];
  return { approve, entries: { inventory: queue, clients: n(summary?.purchases?.requested) + n(summary?.consultas?.new) } };
}
