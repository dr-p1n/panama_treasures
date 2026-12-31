// Test helpers shared by the admin tests (no dependencies; node:test + node:sqlite).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export const b64u = (buf) => Buffer.from(buf).toString('base64url');
export const AUD = 'aud-tag-123';
export const TEAM = 'panamatreasures.cloudflareaccess.com';
export const ISS = `https://${TEAM}`;
export const NOW = 1_800_000_000;

export async function keypair(kid) {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return { priv: kp.privateKey, jwks: { keys: [{ kty: 'RSA', kid, n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig' }] } };
}

export async function sign(priv, header, payload) {
  const h = b64u(JSON.stringify(header));
  const p = b64u(JSON.stringify(payload));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}

/** A payload Access would issue; override fields per test. `now` defaults to the real clock for end-to-end tests. */
export const claims = (over = {}, now = NOW) => ({
  aud: [AUD], iss: ISS, email: 'Dario@Example.com', exp: now + 600, nbf: now - 10, ...over,
});

/** Replace global fetch with a JWKS endpoint for `team`; returns a restore function and a call counter. */
export function stubJwks(jwks, team = TEAM) {
  const real = globalThis.fetch;
  const calls = { n: 0 };
  globalThis.fetch = async (url) => {
    if (String(url) === `https://${team}/cdn-cgi/access/certs`) {
      calls.n++;
      return new Response(JSON.stringify(jwks), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('not stubbed', { status: 500 });
  };
  return { restore: () => { globalThis.fetch = real; }, calls };
}

/** A D1-shaped wrapper over node:sqlite with every migration in ../../migrations applied. */
export function memoryDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const dir = new URL('../../migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => {
      const r = db.prepare(sql).run(...args);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
  });
  // D1's batch is one transaction: every statement applies, or none does.
  const batch = async (stmts) => {
    db.exec('BEGIN');
    try {
      const out = stmts.map((s) => {
        const r = db.prepare(s.sql).run(...s.args);
        return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      });
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
  return { prepare: (sql) => stmt(sql), batch, raw: db };
}

/** Insert a few watches the way the seed script would (ids and slugs fixed, updated_at = t0). */
export function seedWatches(db, t0 = 1_700_000_000_000) {
  const rows = [
    ['pt-001', 'rolex-datejust-116200', 'Available', 9000, 'Rolex', 'Datejust', '116200', 'Automatic', 36, 1, 1],
    ['pt-002', 'omega-seamaster-1', 'Available', 3200, 'Omega', 'Seamaster', 'ST1', 'Quartz', 28, 0, 0],
    ['pt-003', 'cartier-tank-3765', 'Sold', 4100, 'Cartier', 'Tank Solo', '3765', 'Quartz', 27, 1, 0],
    ['pt-004', 'citizen-5-snk', 'Available', 150, 'Citizen', '5', 'SNK', 'Automatic', 37, 0, 0],
    ['pt-005', 'tissot-cheap-1', 'Available', 20, 'Tissot', 'PRX', '1', 'Quartz', 40, 0, 0],
    ['pt-006', 'hamilton-nophoto-1', 'Available', 900, 'Hamilton', 'Khaki', 'H1', 'Automatic', 38, 0, 0],
  ];
  rows.forEach(([id, slug, status, price, brand, model, ref, mov, size, box, papers], i) => {
    db.raw.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at, sold_at) VALUES (?, 'watch', ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, slug, status, price, i + 1, t0, t0, status === 'Sold' ? t0 : null);
    db.raw.prepare(`INSERT INTO watch_specs (item_id, brand, model, reference, movement, case_size_mm, has_box, has_papers) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, brand, model, ref, mov, size, box, papers);
  });
  db.raw.prepare(`INSERT INTO meta (key, value) VALUES ('last_change_at', ?)`).run(String(t0));
  return t0;
}

/** A few content records shaped like the real ones (faqs, about, an article with paragraph arrays). */
export function seedContent(db, t0 = 1_700_000_000_000) {
  const rows = [
    ['faqs', 'FAQS', 'faq-01', 1, { questionEs: '¿Dónde está la tienda?', questionEn: 'Where is the store?', answerEs: 'En San Francisco.', answerEn: 'In San Francisco.' }],
    ['faqs', 'FAQS', 'faq-02', 2, { questionEs: '¿Cuál es el horario?', questionEn: 'What are your opening hours?', answerEs: 'Lunes a viernes.', answerEn: 'Monday to Friday.' }],
    ['about', 'COMMITMENTS', 'verified', 1, { id: 'verified', titleEs: 'Piezas verificadas', titleEn: 'Verified pieces', descEs: 'Garantizamos la calidad de cada artículo.', descEn: 'We guarantee the quality of each item.' }],
    ['precious-metals', 'DESIGNER_JEWELRY', 'main', 1, { titleEs: 'Joyería de diseñador', titleEn: 'Designer jewelry', descEs: 'Valoramos el diseño.', descEn: 'We value the design.' }],
    ['articles', 'ARTICLES', 'why-in-house', 1, { tab: 'educational', slug: 'why-in-house', titleEs: 'Por qué importan', titleEn: 'Why they matter', excerptEs: 'Extracto.', excerptEn: 'Excerpt.', tag: 'Education', date: '2026-06-10', bodyEs: ['Uno.', 'Dos.'], bodyEn: ['One.', 'Two.'] }],
  ];
  for (const [file, name, key, pos, data] of rows) {
    db.raw.prepare(`INSERT INTO content_records (file, export_name, key, position, data, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, 'seed')`).run(file, name, key, pos, JSON.stringify(data), t0);
  }
  db.raw.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES ('last_change_at', ?)`).run(String(t0));
  return t0;
}
