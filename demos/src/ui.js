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
