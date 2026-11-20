// DOM and network helpers. The DOM is built with createElement + textContent only, because the CSP
// forbids inline script and we never trust text. Absent children are skipped (append(null) would write "null").
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

/** Every call carries the header the Worker requires on writes; errors carry the Spanish message the server sent. */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json', 'X-Requested-With': 'admin' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    const err = new Error('Sin conexión. Revise su internet e intente de nuevo.');
    err.code = 'offline';
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'No se pudo completar la solicitud.');
    err.status = res.status;
    err.code = data.error;
    err.data = data;
    throw err;
  }
  return data;
}

/** PUT a file as the raw request body (an image upload). Same header and error shape as `api`. */
export async function uploadFile(path, file) {
  let res;
  try {
    res = await fetch(path, { method: 'PUT', headers: { Accept: 'application/json', 'X-Requested-With': 'admin', 'Content-Type': file.type || 'application/octet-stream' }, credentials: 'same-origin', body: file });
  } catch {
    const err = new Error('Sin conexión. Revise su internet e intente de nuevo.');
    err.code = 'offline';
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'No se pudo subir la imagen.');
    err.status = res.status;
    err.code = data.error;
    throw err;
  }
  return data;
}

let toastTimer = null;
/** A short message at the bottom; `action` adds one button (used for "Deshacer"). */
export function toast(message, { tone = 'ok', action } = {}) {
  let box = document.getElementById('toast');
  if (!box) {
    box = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  // A success shows a check mark so it reads as "done", not as a stray line of text.
  const children = [tone === 'ok' ? el('span', { class: 'toast-mark', 'aria-hidden': 'true' }, '✓') : null, el('span', { class: 'toast-text' }, message)].filter(Boolean);
  if (action) children.push(el('button', { type: 'button', class: 'toast-action', onclick: () => { box.replaceChildren(); action.run(); } }, action.label));
  box.className = `toast ${tone}`;
  box.replaceChildren(...children);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.replaceChildren(), action ? 8000 : tone === 'ok' ? 6000 : 4000);
}
