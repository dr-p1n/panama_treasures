// Tiny DOM helpers shared by the demo pages. Text goes in with textContent only.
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
