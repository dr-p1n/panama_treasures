// pt-admin: the Panama Treasures admin Worker (admin.panamatreasures.com).
// Every request, page, asset or API, passes authenticate() first: the Cf-Access-Jwt-Assertion is
// verified inside the Worker, and with no Access config the answer is 503 on every host.
// Order: Access (who) -> host -> admin_users / OWNER_EMAILS (what role) -> CSRF -> role rules -> handler.
import { authenticate, isLocalHost } from './lib/access.js';
import { can, normEmail, parseOwnerEmails, ROLE_LABEL, tabsFor } from './lib/roles.js';
import { withSecurityHeaders } from './lib/security.js';
import { getAdminUser } from './lib/admin-db.js';
import { SHELL_HTML, denyPage } from './lib/shell.js';
import { messageFor } from './lib/messages.js';
import { handleApi } from './routes/api.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

/** A refusal: JSON for the API, a small Spanish page for a browser. `code` is the English diagnostic. */
function refuse(path, status, code) {
  const message = messageFor(code);
  if (path.startsWith('/admin/api/')) return json({ error: code, message }, status);
  return new Response(denyPage(message, code), { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

const READ = new Set(['GET', 'HEAD']);
const ASSET_RE = /^\/admin\/[a-z0-9-]+\.(js|css|svg)$/;

/** Roles come from OWNER_EMAILS (bootstrap, cannot be lowered) or an active admin_users row; nothing else gets in. */
async function resolveUser(env, auth) {
  if (auth.dev && auth.devOwner) return { user: { email: auth.email, role: 'owner' } };
  const email = normEmail(auth.email);
  if (parseOwnerEmails(env.OWNER_EMAILS).has(email)) return { user: { email, role: 'owner' } };
  if (!env.DB) return { fail: [503, 'db_not_configured'] };
  let row;
  try {
    row = await getAdminUser(env.DB, email);
  } catch (err) {
    console.error(JSON.stringify({ msg: 'admin.user_lookup_failed', err: String(err?.message || err) }));
    return { fail: [503, 'db_error'] };
  }
  if (!row) return { fail: [403, 'not_registered'] };
  return { user: { email, role: row.role, name: row.name || null } };
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  const auth = await authenticate(request, env);
  if (!auth.ok) return refuse(path, auth.status, auth.message);

  // A valid Access token is only ever issued for the admin hostname; check anyway.
  const host = url.hostname.toLowerCase();
  if (!isLocalHost(host)) {
    const adminHost = String(env.ADMIN_HOST || '').trim().toLowerCase();
    if (!adminHost) return refuse(path, 503, 'admin_host_not_configured');
    if (host !== adminHost) return refuse(path, 404, 'wrong_host');
  }

  const who = await resolveUser(env, auth);
  if (who.fail) return refuse(path, who.fail[0], who.fail[1]);
  const { user } = who;

  // Access authenticates with a cookie the browser attaches by itself, so state-changing calls need a
  // header a cross-site form cannot set and, when the browser sends an Origin, one that is this host.
  if (!READ.has(request.method)) {
    const origin = request.headers.get('Origin');
    const site = request.headers.get('Sec-Fetch-Site');
    if (request.headers.get('X-Requested-With') !== 'admin' || (origin && origin !== url.origin) || site === 'cross-site') {
      return refuse(path, 403, 'csrf');
    }
  }

  if (path.startsWith('/admin/api/')) {
    if (!can(user.role, request.method, path)) return refuse(path, 403, 'forbidden_role');
    const res = await handleApi(request, env, { ...user, dev: auth.dev }, url);
    if (res && res.__fail) {
      const { __fail, status, error, ...extra } = res;
      return json({ error, message: messageFor(error), ...extra }, status);
    }
    return res;
  }

  if (!READ.has(request.method)) return refuse(path, 405, 'method_not_allowed');
  if (path === '/' || path === '/admin') return Response.redirect(`${url.origin}/admin/${url.search}`, 302);
  if (path === '/admin/') {
    return new Response(request.method === 'HEAD' ? null : SHELL_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  if (ASSET_RE.test(path) && env.ASSETS) {
    const res = await env.ASSETS.fetch(request);
    // 304 matters: the browser revalidates with If-None-Match, and the asset layer answers 304, not 200.
    if (res.status === 200 || res.status === 304) {
      const out = new Response(res.body, res);
      out.headers.set('Cache-Control', 'private, no-cache'); // behind Access: never a shared cache
      return out;
    }
  }
  return refuse(path, 404, 'not_found');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let res;
    try {
      res = await route(request, env);
    } catch (err) {
      console.error(JSON.stringify({ msg: 'admin.unhandled', err: String(err?.message || err) }));
      res = refuse(url.pathname, 500, 'internal_error');
    }
    const out = withSecurityHeaders(res, url);
    if (!out.headers.has('Cache-Control')) out.headers.set('Cache-Control', 'private, no-store');
    return out;
  },
};
