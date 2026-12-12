// The sales API: the amount really charged and the buyer of a piece marked Sold, and the buyers the team can pick from. Authentication, host,
// role and CSRF are decided in index.js; roles.js lets the owner and sales in (buyers are personal data). Returns null when the path is not one of
// its, so api.js keeps matching.
import { listSettingRows } from '../lib/loyalty-db.js';
import { getItemForSale, getSaleRow, listBuyerRows, listPlatforms, recordSale, removeSale, salesReportRows, setAdSpend } from '../lib/sales-db.js';
import { weekList, weekStartMs } from '../lib/loyalty-reports.js';
import { buildSalesReport, parseAdSpend, parseSalesWeeks } from '../lib/sales-reports.js';
import { parseSale, presentBuyer, presentSale, vipAfterFrom } from '../lib/sales.js';
import { fail, json, readJson } from './api.js';

const ID_RE = /^[a-z0-9-]{3,24}$/;

async function putSale(request, env, itemId, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseSale(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const item = await getItemForSale(env.DB, itemId);
  if (!item) return fail(404, 'not_found');
  if (item.status !== 'Sold') return fail(409, 'not_sold'); // the sale belongs to a piece that is marked Vendido
  const after = vipAfterFrom(await listSettingRows(env.DB));
  const r = await recordSale(env.DB, { item, amountUsd: p.amountUsd, buyer: p.buyer, after, actor: user.email, now: Date.now() });
  if (r.err) return fail(404, r.err);
  console.log(JSON.stringify({ msg: 'sale.recorded', item: itemId, buyer: r.buyerId !== null, vip: r.vip.promoted, by: user.email })); // no name, no phone
  return json({ sale: presentSale(r.sale), vip: r.vip });
}

export async function handleSales(request, env, user, path) {
  if (path !== '/admin/api/sales' && !path.startsWith('/admin/api/sales/')) return null;
  const method = request.method;
  const sub = path.slice('/admin/api/sales'.length);
  if (sub === '/buyers') return method === 'GET' ? json({ buyers: (await listBuyerRows(env.DB)).map(presentBuyer) }) : fail(405, 'method_not_allowed');
  const m = sub.match(/^\/([^/]+)$/);
  if (!m || !ID_RE.test(m[1])) return fail(404, 'not_found');
  if (method === 'GET') return json({ sale: presentSale(await getSaleRow(env.DB, m[1])) });
  if (method === 'PUT') return putSale(request, env, m[1], user);
  return fail(405, 'method_not_allowed');
}


/** The report (owner only): GET ?weeks=4|12|26 and PUT /ad-spend. Returns null when the path is not one of its. */
export async function handleSalesReport(request, env, user, path, url) {
  if (path !== '/admin/api/sales-report' && !path.startsWith('/admin/api/sales-report/')) return null;
  const method = request.method;
  const sub = path.slice('/admin/api/sales-report'.length);
  if (sub === '' && method === 'GET') {
    const now = Date.now();
    const weeks = parseSalesWeeks(url.searchParams.get('weeks'));
    const first = weekList(now, weeks).at(-1);
    const rows = await salesReportRows(env.DB, weekStartMs(first), first);
    if (!rows) return json({ ready: false, now, period: weeks }); // migration 0028 is not in this database yet
    const report = buildSalesReport(now, weeks, rows);
    const known = await listPlatforms(env.DB);
    return json({ ready: true, now, period: weeks, ...report, platforms: [...new Set([...report.platforms, ...known])].sort((a, b) => a.localeCompare(b, 'es')) });
  }
  if (sub === '/ad-spend' && method === 'PUT') {
    const parsed = await readJson(request);
    if (parsed.err) return parsed.err;
    const p = parseAdSpend(parsed.body);
    if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
    try { await setAdSpend(env.DB, { ...p, actor: user.email, now: Date.now() }); } catch (e) { if (/no such table/i.test(String(e?.message))) return fail(409, 'not_ready'); throw e; }
    console.log(JSON.stringify({ msg: 'ad_spend.saved', week: p.weekStart, by: user.email })); // no amount, no platform name
    return json({ ok: true });
  }
  return fail(sub === '' || sub === '/ad-spend' ? 405 : 404, sub === '' || sub === '/ad-spend' ? 'method_not_allowed' : 'not_found');
}
