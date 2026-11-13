// Panama Treasures admin shell. Vanilla JS, no build. Everything shown is Spanish; the DOM is built
// with textContent only (never innerHTML), because the CSP forbids inline script and we never trust text.
const TAB_LABEL = {
  inventory: 'Inventario',
  content: 'Contenido',
  photos: 'Fotos',
  leads: 'Consultas',
  users: 'Usuarios',
};

const app = document.getElementById('app');

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null && c !== false) node.append(c);
  return node;
}

/** Every call carries the header the Worker requires on writes; errors come back with a Spanish message. */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json', 'X-Requested-With': 'admin' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'No se pudo completar la solicitud.');
    err.status = res.status;
    err.code = data.error;
    throw err;
  }
  return data;
}

function render(me) {
  const tabs = el('ul', { class: 'tabs' });
  me.tabs.forEach((t, i) => {
    // Nothing is editable yet, so every tab says so instead of pretending.
    const b = el('button', { class: 'tab', type: 'button', disabled: true, 'aria-current': i === 0 ? 'page' : false },
      TAB_LABEL[t] || t, el('span', { class: 'soon' }, 'en construcción'));
    tabs.append(el('li', {}, b));
  });

  // replaceChildren(null) would write the text "null", so absent parts are filtered out first.
  app.replaceChildren(...[
    el('header', { class: 'bar' },
      el('h1', {}, 'Panama Treasures · Panel'),
      el('div', { class: 'who' }, el('strong', {}, me.email), ` · ${me.roleLabel}`)),
    me.dev ? el('p', { class: 'notice' }, 'Modo local: sin Cloudflare Access.') : null,
    tabs,
    el('section', { class: 'card' },
      el('h2', {}, 'Todavía no hay nada que editar'),
      el('p', { class: 'muted' }, 'Su sesión está verificada. El inventario se podrá editar en el siguiente paso; hasta entonces el sitio público no cambia desde aquí.')),
  ].filter(Boolean));
}

async function boot() {
  try {
    render(await api('/admin/api/me'));
  } catch (err) {
    app.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}

boot();
