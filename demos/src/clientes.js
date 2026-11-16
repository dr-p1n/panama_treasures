// Clientes: the private, invite-only portal for VIP clients, as a preview. The invite gate, the selection, the
// quotes and the requests are simulated in this page; nothing is checked on a server and nothing is stored.
import { el, field, ribbon } from './ui.js';

const D = window.__DEMO__.clientes; // { code, pieces: [{ id, title, priceUsd, photo }] }
const app = document.getElementById('app');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const state = { tab: 'seleccion', requests: [], asked: new Set() };

const QUOTES = [
  { no: 'COT-0001', status: 'Enviada', note: 'Válida por 7 días', ids: [0, 2] },
  { no: 'COT-0002', status: 'Aceptada', note: 'Se coordina la entrega con su asesor', ids: [5] },
];

const TABS = [['seleccion', 'Para usted'], ['cotizaciones', 'Cotizaciones'], ['solicitudes', 'Mis solicitudes'], ['vender', 'Vender o intercambiar'], ['asesor', 'Su asesor']];

function gate() {
  const input = el('input', { type: 'text', id: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Código de invitación' });
  const err = el('p', { class: 'error', role: 'alert' });
  const form = el('form', { class: 'card', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    if (input.value.trim().toUpperCase() === D.code) { state.tab = 'seleccion'; portal(); } else err.textContent = 'Ese código no es válido. Si lo perdió, pida uno nuevo a su asesor.';
  } },
  field('Código de invitación', input, `Código de ejemplo para esta vista previa: ${D.code}`),
  err, el('button', { type: 'submit', class: 'btn primary' }, 'Entrar'));
  app.replaceChildren(
    ribbon('Vista previa · la invitación y los datos son de ejemplo · no se guarda nada'),
    el('main', { class: 'wrap gate' },
      el('header', { style: 'display:grid;gap:12px;text-align:center' },
        el('p', { class: 'eyebrow' }, 'Panama Treasures'),
        el('h1', {}, 'Clientes privados'),
        el('p', { class: 'lede', style: 'margin:0 auto' }, 'Un espacio solo por invitación, para quienes confían en nosotros para encontrar su próxima pieza.')),
      form));
}

function piece(p, i) {
  const asked = state.asked.has(p.id);
  return el('article', { class: 'piece' },
    el('figure', {}, el('img', { src: p.photo, alt: p.title, loading: 'lazy' })),
    el('div', { class: 'body' },
      el('p', { class: 'small' }, `N.º ${p.id.toUpperCase()}`),
      el('h3', {}, p.title),
      el('p', { class: 'price' }, money.format(p.priceUsd)),
      el('button', { type: 'button', class: asked ? 'btn' : 'btn primary', disabled: asked, onclick: () => {
        state.asked.add(p.id);
        state.requests.unshift({ title: p.title, kind: 'Pieza', status: 'Recibida' });
        view();
      } }, asked ? 'Solicitada' : 'Me interesa')));
}

function seleccion() {
  return [el('p', { class: 'lede' }, 'Piezas que su asesor separó para usted antes de publicarlas. En esta vista previa son piezas del catálogo actual, como ejemplo.'),
    el('div', { class: 'grid' }, D.pieces.map(piece))];
}

function cotizaciones() {
  return [el('p', { class: 'lede' }, 'Sus cotizaciones, con lo que incluye cada una. Ejemplos de esta vista previa.'),
    ...QUOTES.map((q) => {
      const items = q.ids.map((i) => D.pieces[i]);
      const total = items.reduce((s, p) => s + p.priceUsd, 0);
      return el('section', { class: 'card' },
        el('div', { class: 'row' }, el('h3', {}, q.no), el('span', { class: q.status === 'Aceptada' ? 'pill solid' : 'pill' }, q.status)),
        el('ul', { style: 'margin:0;padding-left:20px;display:grid;gap:4px' }, items.map((p) => el('li', {}, `${p.title} · ${money.format(p.priceUsd)}`))),
        el('hr', { class: 'rule' }),
        el('div', { class: 'row' }, el('span', { class: 'small' }, q.note), el('span', { class: 'price' }, money.format(total))));
    })];
}

function solicitudes() {
  if (!state.requests.length) return [el('p', { class: 'lede' }, 'Todavía no ha pedido nada. Cuando marque «Me interesa» en una pieza, o envíe una pieza para vender, aparecerá aquí.')];
  return [el('p', { class: 'lede' }, 'Lo que ha pedido en esta sesión. Su asesor le responde por WhatsApp.'),
    ...state.requests.map((r) => el('section', { class: 'card' },
      el('div', { class: 'row' }, el('h3', {}, r.title), el('span', { class: 'pill dim' }, r.kind)),
      el('p', { class: 'small' }, `${r.status} · su asesor le responderá por WhatsApp.`)))];
}

function vender() {
  const what = el('textarea', { id: 'what', rows: '4', maxlength: '400', placeholder: 'Marca, modelo, referencia, si tiene caja y papeles…' });
  const photos = el('input', { type: 'file', id: 'photos', accept: 'image/*', multiple: true });
  const done = el('p', { class: 'small', role: 'status' });
  return [el('p', { class: 'lede' }, 'Cuéntenos qué pieza quiere vender o intercambiar. Su asesor la revisa con usted en persona. Esto no es un avalúo ni una oferta de compra.'),
    el('form', { class: 'card', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      if (!what.value.trim()) { done.textContent = 'Describa la pieza para enviar la solicitud.'; return; }
      state.requests.unshift({ title: what.value.trim().slice(0, 80), kind: 'Venta o intercambio', status: 'Recibida' });
      state.tab = 'solicitudes';
      view();
    } },
    field('¿Qué pieza es?', what), field('Fotos (opcional)', photos, 'En esta vista previa las fotos no se suben a ninguna parte.'),
    done, el('button', { type: 'submit', class: 'btn primary' }, 'Enviar solicitud'))];
}

function asesor() {
  return [el('section', { class: 'card' },
    el('p', { class: 'eyebrow' }, 'Su asesor'),
    el('h2', {}, 'Dario'),
    el('p', {}, 'Ventas, abastecimiento y reparación de relojes. Conoce las marcas y referencias que pasan por el mostrador.'),
    el('p', { class: 'small' }, 'Texto de presentación en borrador, pendiente de su aprobación. La conversación se coordina por WhatsApp; en esta vista previa no hay mensajes.'))];
}

const VIEWS = { seleccion, cotizaciones, solicitudes, vender, asesor };
const body = el('div', { style: 'display:grid;gap:20px' });
let tabsEl;

function view() {
  if (tabsEl) for (const b of tabsEl.children) b.setAttribute('aria-pressed', String(b.dataset.tab === state.tab));
  const n = state.requests.length;
  if (tabsEl) tabsEl.querySelector('[data-tab=solicitudes]').textContent = n ? `Mis solicitudes (${n})` : 'Mis solicitudes';
  body.replaceChildren(...VIEWS[state.tab]());
}

function portal() {
  tabsEl = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Secciones' },
    TABS.map(([v, l]) => el('button', { type: 'button', class: 'tab', 'data-tab': v, 'aria-pressed': String(v === state.tab), onclick: () => { state.tab = v; view(); } }, l)));
  app.replaceChildren(
    ribbon('Vista previa · piezas, cotizaciones y mensajes de ejemplo · no se guarda nada'),
    el('main', { class: 'wrap wide' },
      el('header', { class: 'row', style: 'align-items:flex-end' },
        el('div', { style: 'display:grid;gap:8px' }, el('p', { class: 'eyebrow' }, 'Panama Treasures · Clientes privados'), el('h1', {}, 'Bienvenido, cliente')),
        el('button', { type: 'button', class: 'btn', onclick: () => { state.requests = []; state.asked = new Set(); gate(); } }, 'Salir')),
      tabsEl, body));
  view();
}

gate();
