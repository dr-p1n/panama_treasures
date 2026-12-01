#!/usr/bin/env node
// Export `ready` campaigns (seasonal landing pages) from D1 -> src/data/campaigns.json.
//
//   node scripts/export-campaigns-from-d1.mjs                  # real D1 over Cloudflare's REST API
//   node scripts/export-campaigns-from-d1.mjs --sqlite PATH    # a local SQLite file (tests)
//   --root DIR                                                  # a copy of the repo (tests)
//
// The real D1 needs CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and D1_DATABASE_ID, like the other exporters.
// A piece marked Vendido leaves the campaign page at the next publish: the export skips it. D1 keeps its row (and its campaign
// price), so a piece set back to Disponible or Reservado returns to the page with the price it had.
// Draft and archived campaigns are never exported. A ready campaign that still contains a [[CONFIRM: ...]]
// placeholder is held back (same rule as the copy editor: nothing unresolved is published) and named on stderr.
// Unlike the content export, "no campaigns" is a normal state: the file becomes []. A failed query throws and
// writes nothing, so a D1 outage can never wipe a live campaign. Output is deterministic (stable key order,
// two-space JSON, trailing newline), so an unchanged D1 produces no diff. Needs Node 22.18+.
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CONFIRM_RE } from '../admin/public/admin/lint.js';
import { toExport } from '../admin/src/lib/campaigns.js';
import { REPO, requireModernNode } from './content-modules.mjs';

requireModernNode();
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg('--root') || REPO;
export const OUT = (r) => `${r}/src/data/campaigns.json`;

const Q_CAMPAIGNS = `SELECT id, slug, status, title_es, title_en, subtitle_es, subtitle_en, intro_es, intro_en, terms_es, terms_en,
  cta_label_es, cta_label_en, cta_message_es, cta_message_en, hero_image, starts_at, ends_at,
  form_enabled, form_heading_es, form_heading_en, form_button_es, form_button_en, form_thanks_es, form_thanks_en, form_ask_email, form_ask_message
  FROM campaigns WHERE status = 'ready' ORDER BY id`;
const READY = `campaign_id IN (SELECT id FROM campaigns WHERE status = 'ready')`;
const SOLD = `item_id IN (SELECT id FROM items WHERE status = 'Sold')`;
const Q_ITEMS = `SELECT campaign_id, item_id, price_usd, was_price_usd FROM campaign_items
  WHERE ${READY} AND NOT (${SOLD}) ORDER BY campaign_id, position, item_id`;
const Q_SOLD = `SELECT campaign_id, item_id FROM campaign_items WHERE ${READY} AND ${SOLD} ORDER BY campaign_id, item_id`;

async function query(sql) {
  if (arg('--sqlite')) {
    const db = new DatabaseSync(arg('--sqlite'), { readOnly: true });
    try { return db.prepare(sql).all().map((r) => ({ ...r })); } finally { db.close(); }
  }
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: database } = process.env;
  for (const [k, v] of Object.entries({ CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: database })) {
    if (!v) throw new Error(`Missing environment variable ${k} (need CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID)`);
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw new Error(`D1 query failed: HTTP ${res.status} ${JSON.stringify(body.errors || '').slice(0, 400)} (are migrations 0006_campaigns.sql and 0007_campaign_forms.sql applied?)`);
  return body.result[0].results;
}

const parse = (text, what) => { try { return JSON.parse(text); } catch { throw new Error(`Invalid JSON in ${what}`); } };

const campaigns = await query(Q_CAMPAIGNS);
const itemRows = await query(Q_ITEMS);
const soldRows = await query(Q_SOLD);
const out = [];
for (const r of campaigns) {
  const c = {
    id: r.id, slug: r.slug, status: r.status,
    titleEs: r.title_es, titleEn: r.title_en, subtitleEs: r.subtitle_es, subtitleEn: r.subtitle_en,
    introEs: parse(r.intro_es, `${r.id}.intro_es`), introEn: parse(r.intro_en, `${r.id}.intro_en`),
    termsEs: parse(r.terms_es, `${r.id}.terms_es`), termsEn: parse(r.terms_en, `${r.id}.terms_en`),
    ctaLabelEs: r.cta_label_es, ctaLabelEn: r.cta_label_en, ctaMessageEs: r.cta_message_es, ctaMessageEn: r.cta_message_en,
    heroImage: r.hero_image, startsAt: r.starts_at, endsAt: r.ends_at,
    formEnabled: Boolean(r.form_enabled), formHeadingEs: r.form_heading_es, formHeadingEn: r.form_heading_en, formButtonEs: r.form_button_es, formButtonEn: r.form_button_en,
    formThanksEs: r.form_thanks_es, formThanksEn: r.form_thanks_en, formAskEmail: r.form_ask_email, formAskMessage: r.form_ask_message,
  };
  const text = JSON.stringify(c);
  if (CONFIRM_RE.test(text)) { console.error(`Held back ${r.slug}: it still has a [[CONFIRM]] placeholder.`); continue; }
  const items = itemRows.filter((i) => i.campaign_id === r.id).map((i) => ({ itemId: i.item_id, priceUsd: i.price_usd, wasPriceUsd: i.was_price_usd }));
  out.push(toExport(c, items));
}

if (soldRows.length) console.error(`Left out ${soldRows.length} sold piece(s): ${soldRows.map((r) => r.item_id).join(', ')}`);

const next = `${JSON.stringify(out, null, 2)}\n`;
let before = null;
try { before = readFileSync(OUT(root), 'utf8'); } catch { /* first export */ }
if (before !== next) writeFileSync(OUT(root), next);
console.error(`Exported ${out.length} ready campaign(s)${before === next ? ' (unchanged)' : ''}`);
