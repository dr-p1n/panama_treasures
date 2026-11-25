// Tiny DOM helpers shared by the Consulta digital islands (Quilate and Buril). Text goes in with textContent only.
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'value') node.value = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

let uid = 0;
export const nextId = (p = 'f') => `${p}${++uid}`;

/** A group of radio "chips": returns { node, get() }. */
export function choices(name, options, initial, onChange) {
  let value = initial;
  const node = el('div', { class: 'choices', role: 'radiogroup' },
    options.map(([v, label]) => {
      const input = el('input', { type: 'radio', name, value: v, checked: v === initial, onchange: () => { value = v; onChange?.(v); } });
      return el('label', { class: 'choice' }, input, el('span', {}, label));
    }));
  return { node, get: () => value };
}

export const field = (label, control, hint) => {
  const id = nextId();
  if (control.id === '' || !control.id) control.id = id;
  return el('div', { class: 'field' }, el('label', { for: control.id }, label), control, hint ? el('p', { class: 'hint' }, hint) : null);
};

export const group = (label, control, hint) =>
  el('div', { class: 'field', role: 'group' }, el('p', { class: 'label' }, label), control, hint ? el('p', { class: 'hint' }, hint) : null);

export const list = (title, items) => (items && items.length
  ? el('section', {}, el('h3', {}, title), el('ul', {}, items.map((t) => el('li', {}, t))))
  : null);

export const ribbon = (text) => el('div', { class: 'ribbon', role: 'note' }, text);

const SVG_NS = 'http://www.w3.org/2000/svg';
/** SVG element builder. Attributes only (no inline script); children are nodes or text. */
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) node.setAttribute(k, String(v));
  for (const c of children.flat()) if (c != null && c !== false) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return node;
}

/** Point on a circle, degrees measured counter-clockwise from the +x axis (180 = left, 0 = right, 90 = up). */
export const polar = (cx, cy, r, deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)];
/** Arc path on the upper half circle from deg0 to deg1 (deg0 > deg1, left to right). */
export function arcPath(cx, cy, r, deg0, deg1) {
  const [x0, y0] = polar(cx, cy, r, deg0);
  const [x1, y1] = polar(cx, cy, r, deg1);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// ── Free report, shared by the demos: share with the shop's specialist over WhatsApp, or print/save a one-page PDF. Made on the device; nothing is stored. ──
const SHARE_URL = '/api/go/whatsapp'; // the site's own redirect: it holds the shop number and logs only the click

/** `answers` is [[question, answer], ...]; `intro` and `closing` frame the WhatsApp message. */
export const shareMessage = (intro, answers, closing) => [intro, ...answers.map(([q, a]) => `${q}: ${a}`), closing].filter(Boolean).join('\n');

export const reportCard = (message, owner = 'Daniel', channel = 'consulta-quilate') => el('div', { class: 'gcard download no-print' },
  el('h3', {}, 'Comparte tu mercancía'),
  el('p', { class: 'small' }, `Mándale a ${owner} lo que tienes y te responderemos. Tu reporte es gratis: descárgalo o envíalo por WhatsApp. Lo armamos en tu dispositivo y no se guarda nada.`),
  el('div', { class: 'actions' },
    el('a', { class: 'btn primary', href: `${SHARE_URL}?channel=${channel}&msg=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener noreferrer' }, `Compartir con ${owner}`),
    el('button', { type: 'button', class: 'btn', onclick: () => window.print() }, 'Descargar reporte gratis (PDF)')),
  el('p', { class: 'hint' }, 'Los precios solo se dan en el local. Para el PDF se abre la ventana de impresión: elige «Guardar como PDF».'));

export const printHead = (tool, answers) => el('div', { class: 'print-only print-head' },
  el('p', { class: 'eyebrow' }, `Panama Treasures · ${tool}`),
  el('h1', {}, 'Tu reporte de lectura'),
  el('p', { class: 'small' }, `Preliminar · ${new Date().toLocaleDateString('es-PA', { day: 'numeric', month: 'long', year: 'numeric' })}`),
  el('dl', { class: 'answers' }, answers.flatMap(([q, a]) => [el('dt', {}, q), el('dd', {}, a)])));

export const printFoot = (owner = 'Daniel') => el('p', { class: 'print-only small print-foot' },
  `Lectura preliminar hecha con lo que la persona respondió, sin ver la pieza. No es un avalúo ni una oferta de compra. Los precios solo se dan en el local. ${owner} la confirma con la pieza en la mano. panamatreasures.com`);

// ── Material tiles: what the material IS (element symbol and atomic number for the metals, the mineral's formula for the stones) ──
export const CHEM = {
  oro: ['Au', 'Z 79'], plata: ['Ag', 'Z 47'], platino: ['Pt', 'Z 78'], diamante: ['C', 'carbono'],
  esmeralda: ['Be₃Al₂Si₆O₁₈', 'berilo + Cr, V'], rubi: ['Al₂O₃', 'corindón + Cr'], zafiro: ['Al₂O₃', 'corindón + Fe, Ti'],
  otra_gema: ['···', 'otra composición'], no_se: ['?', 'por determinar'],
};
export const chem = (key) => el('span', { class: `chem${key === 'no_se' ? ' chem-unknown' : ''}`, 'aria-hidden': 'true' },
  el('span', { class: `chem-sym${(CHEM[key] || ['·'])[0].length > 6 ? ' long' : ''}` }, (CHEM[key] || ['·'])[0]), el('span', { class: 'chem-note' }, (CHEM[key] || ['', ''])[1]));
