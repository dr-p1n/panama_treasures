// Panama Treasures admin shell. Vanilla JS, no build. Everything shown is Spanish.
import { api, el } from './dom.js';
import { renderAppointments } from './appointments.js';
import { renderCampaigns } from './campaigns.js';
import { renderCampaignLog } from './campaign-log.js';
import { renderConsultas } from './consultas.js';
import { renderTodo } from './todo.js';
import { renderContent } from './content.js';
import { renderDrafts } from './drafts.js';
import { renderDraftsAll } from './drafts-all.js';
import { renderLabels } from './labels.js';
import { pieceFromQuery, tabOfPiece } from './labels-format.js';
import { renderInventory } from './inventory.js';
import { renderJewelry } from './jewelry.js';
import { renderCollectibles } from './collectibles.js';
import { renderJewelryDrafts } from './jewelry-drafts.js';
import { renderCollectibleDrafts } from './collectible-drafts.js';
import { renderPipeline } from './pipeline.js';
import { renderVip } from './vip.js';
import { renderPrivateMenu } from './private-menu.js';
import { renderSalesReport } from './sales-report.js';
import { renderGameBoards, renderGameLaunches } from './game.js';
import { codeFromQuery } from './loyalty-format.js';
import { renderLoyaltyCards, renderLoyaltyPoints, renderLoyaltyPurchases, renderLoyaltyReports, renderLoyaltySettings, renderLoyaltySummary, renderLoyaltyTexts, renderLoyaltyWishlists } from './loyalty.js';
import { renderSummary } from './summary.js';
import { confirmLeave, setDirty } from './guard.js';
import { startBack, wentTo } from './back.js';
import { TAB_LABEL, badgeCounts, buildNav, firstTab, locate, pageHead, phoneNav } from './nav.js';
import { icon } from './icons.js';
import { createMoreMenu } from './more-menu.js';

const BUILT = new Set(['summary', 'inventory', 'jewelry', 'collectibles', 'labels', 'approve-all', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'campaign-log', 'sales-report', 'pipeline', 'leads', 'consultas', 'vip', 'private-menu', 'todo', 'loyalty-summary', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'loyalty-wishlists', 'loyalty-reports', 'loyalty-settings', 'loyalty-texts', 'game-launches', 'game-boards']); // every other tab says "en construcción" instead of pretending

const app = document.getElementById('app');
const PREVIEW = new Proxy({}, { get: (_, tab) => globalThis.__PT_PREVIEW_TABS__?.[tab] }); // read lazily; empty in production

function render(me) {
  const body = el('div', { class: 'tab-body' });
  const title = el('h2', { class: 'page-title' });
  const about = el('p', { class: 'page-about' });
  const nav = el('nav', { class: 'nav', 'aria-label': 'Secciones del panel' });
  const subnav = el('div', { class: 'subnav', 'aria-label': 'Pantallas de la sección' });
  const filters = el('div', { class: 'subnav filters', 'aria-label': 'Filtrar por tipo' });
  const menu = buildNav(me.tabs);
  const phone = phoneNav(menu);
  const list = el('ul', { class: 'tabs tabs-wide' });   // the side list of the wide screen
  const bar = el('ul', { class: 'tabs tabs-phone' });   // under 960 px: four sections and "Menú"; the side list is hidden there
  const moreMenu = createMoreMenu({ entries: phone.more, onPick: (tab) => show(tab), opener: () => bar.querySelector('[data-key="more"]') });
  const fromHash = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  let scanned = codeFromQuery(location.search);   // a QR scanned with the phone camera opens the admin as /?c=DS-XXXX
  let piece = pieceFromQuery(location.search);   // a label's QR opens the admin as /?p=pt-001: that piece, open in its inventory
  const pieceTab = locate(menu, tabOfPiece(piece)) ? tabOfPiece(piece) : '';
  const takePiece = () => { const p = piece; piece = ''; return { focus: p }; };
  let current = scanned && locate(menu, 'loyalty-cards') ? 'loyalty-cards' : pieceTab || (locate(menu, fromHash) ? fromHash : menu[0]?.views[0]?.tabs[0]);
  const lastTab = {};   // entry id -> the tab last open in it, so coming back lands where you were
  let counts = badgeCounts(null);
  nav.append(list, bar);   // both stay in place: moving the bar would drop the keyboard focus on it

  function show(tab, fromBack = false) {
    if (tab !== current && !confirmLeave()) return;
    const isNew = tab !== current;   // the first screen and a redraw of the open one add no history entry
    setDirty(false);
    current = tab;
    const at = locate(menu, tab);
    if (at) lastTab[at.entry.id] = tab;
    const head = pageHead(menu, tab);
    title.textContent = head.title;
    about.textContent = head.about;
    about.hidden = !head.about;
    about.dataset.tab = tab;   // admin.css hides this sentence on a phone where the screen needs the room
    drawMenu();
    if (!fromBack) { const u = new URL(location.href); u.searchParams.delete('c'); u.searchParams.delete('p'); u.hash = `#/${tab}`; wentTo(u, isNew); }
    body.scrollTop = 0;
    refreshBadges();
    if (tab === 'summary') return renderSummary(body, me, show);
    if (tab === 'inventory') return renderInventory(body, me, takePiece());
    if (tab === 'jewelry') return renderJewelry(body, me, takePiece());
    if (tab === 'collectibles') return renderCollectibles(body, me, takePiece());
    if (tab === 'labels') return renderLabels(body, me);
    if (tab === 'approve-all') return renderDraftsAll(body, me);
    if (tab === 'drafts') return renderDrafts(body, me);
    if (tab === 'jewelry-drafts') return renderJewelryDrafts(body, me, 'jewelry');
    if (tab === 'gem-drafts') return renderJewelryDrafts(body, me, 'gem');
    if (tab === 'collectible-drafts') return renderCollectibleDrafts(body, me);
    if (tab === 'content') return renderContent(body);
    if (tab === 'campaigns') return renderCampaigns(body);
    if (tab === 'campaign-log') return renderCampaignLog(body);
    if (tab === 'pipeline') return renderPipeline(body, me, show);
    if (tab === 'todo') return renderTodo(body, me, show);
    if (tab === 'leads') return renderAppointments(body);
    if (tab === 'consultas') return renderConsultas(body);
    if (tab === 'vip') return renderVip(body);
    if (tab === 'private-menu') return renderPrivateMenu(body);
    if (tab === 'sales-report') return renderSalesReport(body);
    if (tab === 'loyalty-summary') return renderLoyaltySummary(body, me, show);
    if (tab === 'loyalty-purchases') return renderLoyaltyPurchases(body, me);
    if (tab === 'loyalty-points') return renderLoyaltyPoints(body, me);
    if (tab === 'loyalty-cards') { const first = scanned; scanned = ''; return renderLoyaltyCards(body, me, first); }
    if (tab === 'loyalty-settings') return renderLoyaltySettings(body);
    if (tab === 'loyalty-reports') return renderLoyaltyReports(body);
    if (tab === 'loyalty-wishlists') return renderLoyaltyWishlists(body);
    if (tab === 'loyalty-texts') return renderLoyaltyTexts(body);
    if (tab === 'game-launches') return renderGameLaunches(body);
    if (tab === 'game-boards') return renderGameBoards(body, me);
    if (PREVIEW[tab]) return PREVIEW[tab](body, me); // only the static demo registers any (see admin/demo)
    body.replaceChildren(el('section', { class: 'card' },
      el('h2', {}, 'En construcción'),
      el('p', { class: 'muted' }, `${pageHead(menu, tab).title} todavía no se puede usar desde aquí.`)));
  }

  const badge = (n, what) => (n ? el('span', { class: 'nav-n', 'aria-label': `${n} ${what}` }, String(n)) : null);

  /** The phone bar, redrawn with the side list; a button that had the keyboard focus keeps it. */
  function drawBar(at) {
    const held = bar.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const item = (key, attrs, ...children) => el('li', {}, el('button', { class: 'tab', type: 'button', 'data-key': key, ...attrs }, ...children));
    bar.replaceChildren(...phone.bar.map((entry) => item(entry.id, {
      'data-tab': lastTab[entry.id] || firstTab(entry.views[0]), 'aria-current': at?.entry.id === entry.id ? 'page' : 'false',
      onclick: () => show(lastTab[entry.id] || firstTab(entry.views[0])),
    }, icon(entry.icon), el('span', { class: 'nav-text' }, entry.label), badge(counts.entries[entry.id] || 0, 'por atender'))));
    if (phone.more.length) {
      const n = phone.more.reduce((sum, e) => sum + (counts.entries[e.id] || 0), 0);
      bar.append(item('more', { 'aria-haspopup': 'dialog', 'aria-current': phone.more.includes(at?.entry) ? 'page' : 'false', onclick: () => moreMenu.open(current) },
        icon('menu'), el('span', { class: 'nav-text' }, 'Menú'), badge(n, 'por atender')));
    }
    if (held) bar.querySelector(`[data-key="${held}"]`)?.focus();
  }

  /** The entries (a side list on a wide screen, a bar at the bottom on a phone), the screens of the open entry, and the queue's filter. */
  function drawMenu() {
    const at = locate(menu, current);
    list.replaceChildren();
    for (const entry of menu) {
      const here = at?.entry.id === entry.id;
      const n = counts.entries[entry.id] || 0;
      // On a wide screen the screens of every entry sit under it, always drawn (on a phone the chips do that job, see drawBar).
      const subs = entry.views.length > 1 ? el('ul', { class: 'subs', 'aria-label': entry.label }, ...entry.views.map((v) => {
        const open = here && v === at.view;
        const m = v.id === 'approve' ? counts.entries.inventory : 0;
        return el('li', {}, el('button', {
          class: 'sub', type: 'button', 'data-tab': lastTab[`${entry.id}:${v.id}`] || firstTab(v), 'aria-current': open ? 'page' : 'false',
          onclick: () => show(open ? current : lastTab[`${entry.id}:${v.id}`] || firstTab(v)),
        }, el('span', {}, v.label), m ? el('span', { class: 'sub-n', 'aria-label': `${m} por aprobar` }, String(m)) : null));
      })) : null;
      list.append(el('li', { class: here ? 'is-open' : '' }, el('button', {
        class: 'tab', type: 'button', 'data-tab': lastTab[entry.id] || firstTab(entry.views[0]), 'aria-current': here ? 'page' : 'false',
        onclick: () => show(lastTab[entry.id] || firstTab(entry.views[0])),
      }, icon(entry.icon), el('span', { class: 'nav-text' }, entry.label), badge(n, 'por atender')), subs));
    }
    drawBar(at);

    const views = at && at.entry.views.length > 1 ? at.entry.views : [];
    subnav.replaceChildren(...views.map((v) => {
      const open = v === at.view;
      const n = v.id === 'approve' ? counts.entries.inventory : 0;
      return el('button', { class: 'chip', type: 'button', 'aria-pressed': open ? 'true' : 'false', 'aria-current': open ? 'page' : 'false', onclick: () => show(open ? current : lastTab[`${at.entry.id}:${v.id}`] || firstTab(v)) },
        v.label, n ? el('span', { class: 'chip-n' }, String(n)) : null);
    }));
    subnav.hidden = !views.length;
    subnav.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });   // on a phone the open screen's chip may be off to the right

    const kinds = at && at.view.tabs.length > 1 ? at.view.tabs : [];
    filters.replaceChildren(...kinds.map((t) => {
      const open = t === current;
      return el('button', { class: 'chip', type: 'button', 'aria-pressed': open ? 'true' : 'false', onclick: () => show(t) },
        TAB_LABEL[t] || t, counts.approve[t] ? el('span', { class: 'chip-n' }, String(counts.approve[t])) : null);
    }));
    filters.hidden = !kinds.length;
    if (at) lastTab[`${at.entry.id}:${at.view.id}`] = current;
  }

  /** The numbers on the menu come from the same summary the first screen uses; a failure just leaves them off. */
  async function refreshBadges() {
    try {
      counts = badgeCounts(await api('/admin/api/summary'));
      drawMenu();
    } catch { /* no badges is fine */ }
  }

  // append(null) would write the text "null", so absent parts are filtered out first.
  app.className = 'app ws';
  app.replaceChildren(...[
    el('aside', { class: 'side' },
      el('div', { class: 'brand' }, el('h1', {}, 'Panama Treasures'), el('p', { class: 'brand-sub' }, 'Panel del equipo')),
      nav,
      el('div', { class: 'who' }, el('strong', {}, me.email), el('span', { class: 'role' }, me.roleLabel))),
    el('main', { class: 'main' },
      el('header', { class: 'page-head' }, el('div', {}, title, about), me.dev ? el('span', { class: 'badge' }, 'Modo local') : null),
      subnav, filters, body),
    moreMenu.node,
  ].filter(Boolean));
  startBack({ current: () => current, knows: (t) => Boolean(locate(menu, t)), open: (t) => { show(t, true); window.scrollTo(0, 0); } });
  if (current) show(current);
}

async function boot() {
  try {
    render(await api('/admin/api/me'));
  } catch (err) {
    app.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}

// `boot` is exported only so the static demo (admin/demo) can redraw after switching role; the Worker never imports it.
export { boot };
if (!globalThis.__PT_DEMO__) boot();
