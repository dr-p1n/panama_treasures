// "Publicar": ask GitHub to run publish-inventory.yml, which exports D1, regenerates the site snapshot,
// commits it to main and deploys. The Worker only dispatches; it never writes to the repository.
// Needs GITHUB_DISPATCH_TOKEN (a fine-grained PAT, Actions: read & write on this repo, nothing else).
import { getMeta, setMeta } from './admin-db.js';
import { onSite, toItem } from './inventory.js';

export const THROTTLE_MS = 60_000;
const DEFAULTS = { repo: 'dr-p1n/panama_treasures', workflow: 'publish-inventory.yml', ref: 'main', api: 'https://api.github.com' };

export const publishConfigured = (env) => Boolean(String(env.GITHUB_DISPATCH_TOKEN || '').trim());

/** Meta facts the banner needs. `unpublished` is true when something changed after the last recorded publish. */
export async function publishState(db, env) {
  const m = await getMeta(db, ['last_change_at', 'last_published_at', 'last_dispatch_at']);
  const num = (v) => (v == null || v === '' ? null : Number(v));
  const lastChangeAt = num(m.last_change_at);
  const lastPublishedAt = num(m.last_published_at);
  return {
    configured: publishConfigured(env),
    lastChangeAt,
    lastPublishedAt,
    lastDispatchAt: num(m.last_dispatch_at),
    unpublished: lastChangeAt != null && (lastPublishedAt == null || lastChangeAt > lastPublishedAt),
  };
}

/**
 * Dispatch the workflow. Returns { ok: true } or { ok: false, status, code }.
 * Throttled to one dispatch a minute, so a nervous double-tap does not queue two runs
 * (the workflow's own concurrency group collapses the rest).
 */
export async function dispatchPublish(db, env, { now = Date.now(), fetchImpl = fetch } = {}) {
  if (!publishConfigured(env)) return { ok: false, status: 503, code: 'publish_not_configured' };
  const { lastDispatchAt } = await publishState(db, env);
  if (lastDispatchAt != null && now - lastDispatchAt < THROTTLE_MS) return { ok: false, status: 429, code: 'publish_throttled' };

  const repo = String(env.GITHUB_REPO || DEFAULTS.repo);
  const workflow = String(env.GITHUB_WORKFLOW || DEFAULTS.workflow);
  const api = String(env.GITHUB_API_BASE || DEFAULTS.api).replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w.-]+\.ya?ml$/.test(workflow)) return { ok: false, status: 503, code: 'publish_not_configured' };

  let res;
  try {
    res = await fetchImpl(`${api}/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${String(env.GITHUB_DISPATCH_TOKEN).trim()}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'pt-admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: String(env.GITHUB_REF || DEFAULTS.ref) }),
    });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'publish.unreachable', err: String(err?.message || err) }));
    return { ok: false, status: 502, code: 'github_unreachable' };
  }
  if (res.status !== 204) {
    // Status only: never the response body or the token.
    console.error(JSON.stringify({ msg: 'publish.rejected', status: res.status }));
    return { ok: false, status: 502, code: 'github_rejected', githubStatus: res.status };
  }
  await setMeta(db, 'last_dispatch_at', now);
  return { ok: true, at: now };
}

const pieceTitle = (i) => [i.brand, i.model, i.reference].filter(Boolean).join(' ');

/**
 * What the next publish will do to the watch catalog, piece by piece, read from D1 against the snapshot of the last publish
 * (meta.published_state). Pure: `rows` are the watch rows, `published` the parsed snapshot or null.
 *   newPieces  not on the site yet and will go live
 *   changed    on the site, with a different status, price, box or papers: [{ field, from, to }]
 *   removed    on the site now, but will come off (a rule now drops it)
 *   leftOut    touched since the last publish but will not go live, with the reasons (e.g. no_photo)
 * `known` is false when no publish has been recorded, so nothing can be compared.
 * Jewelry, gems, page copy and campaigns have no snapshot, so they are not listed here (the client says so).
 */
export function publishPreview(rows, published, lastPublishedAt, excluded) {
  const out = { known: Boolean(published) && lastPublishedAt != null, newPieces: [], changed: [], removed: [], leftOut: [] };
  if (!out.known) return out;
  for (const row of rows) {
    const item = toItem(row);
    const site = onSite(item, published, lastPublishedAt, excluded);
    const base = { id: item.id, title: pieceTitle(item) };
    const was = published[item.slug];
    if (site.state === 'pending' && site.isNew) out.newPieces.push({ ...base, priceUsd: item.priceUsd, status: item.status });
    else if (site.state === 'pending' && was) {
      const changes = [];
      if (was.s !== item.status) changes.push({ field: 'status', from: was.s, to: item.status });
      if (was.p !== item.priceUsd) changes.push({ field: 'priceUsd', from: was.p, to: item.priceUsd });
      if (was.b !== item.hasBox) changes.push({ field: 'hasBox', from: was.b, to: item.hasBox });
      if (was.a !== item.hasPapers) changes.push({ field: 'hasPapers', from: was.a, to: item.hasPapers });
      if (changes.length) out.changed.push({ ...base, changes });
    } else if (site.state === 'off' && was) out.removed.push({ ...base, reasons: site.reasons || [] });
    else if (site.state === 'off' && item.updatedAt > lastPublishedAt) out.leftOut.push({ ...base, reasons: site.reasons || [] });
  }
  return out;
}
