#!/usr/bin/env node
/**
 * Local-only admin server for Panama Treasures catalog evals.
 *
 *   npm run admin
 *
 * Binds to 0.0.0.0:3100 (LAN only, never internet). Same Wi-Fi devices
 * can browse to http://<mac-lan-ip>:3100/ so you can flag issues from
 * your phone while walking through the catalog.
 *
 * Tabs in the UI:
 *   - Photo Review: approve/reject staged transparent-PNG photos
 *   - Eval Grid:    all watches with photo + data + per-card Flag button
 *   - Edit Row:     update price / box / papers / status; writes CSV +
 *                   runs the importer
 *
 * Never deploys: lives outside src/app/, only invoked via the npm script.
 */
import { createServer } from 'node:http';
import { promises as fs } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

const HOST = '0.0.0.0'; // listen on all interfaces (loopback + LAN); macOS firewall may prompt on first launch
const PORT = 3100;

const CATALOG_DIR = path.join(REPO, 'public/images/watches/catalog');
const STAGING_DIR = path.join(CATALOG_DIR, '_staging');
const UPLOAD_TMP_DIR = path.join(STAGING_DIR, '_raw');
const WATCHES_JSON = path.join(REPO, 'src/data/watches.json');
const CATALOGS_DIR = path.join(REPO, 'catalogo mayo');
const UI_DIR = path.join(__dirname, 'admin-ui');
const EDIT_SCRIPT = path.join(__dirname, 'edit-catalog-row.py');
const PROCESS_PHOTO_SCRIPT = path.join(__dirname, 'process-photo.py');
const ROTATE_SCRIPT = path.join(__dirname, 'rotate-staged.py');
const EXTRACT_PDF_SCRIPT = path.join(__dirname, 'extract-pdf-photos.py');
const XREF_REPORTS_DIR = path.join(__dirname, '_xref-reports');
const ISSUES_FILE = path.join(__dirname, '_photo-issues.json');

function getLanIps() {
  const out = [];
  const ifaces = networkInterfaces();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) out.push(iface.address);
    }
  }
  return out;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const ALLOWED_FIELDS = new Set(['price', 'hasBox', 'hasPapers', 'status']);
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB raw image (after base64 decode)
const ALLOWED_MIME_PREFIXES = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function isSafeSlug(s) {
  return typeof s === 'string' && SLUG_RE.test(s) && s.length <= 120;
}

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
  });
  res.end(data);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

async function readBody(req, maxBytes = 2 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error(`request body exceeds ${maxBytes} bytes`);
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('invalid JSON');
    err.status = 400;
    throw err;
  }
}

async function serveStaticFile(res, absPath, baseDir) {
  // Defense-in-depth: confirm resolved path is inside baseDir
  const resolved = path.resolve(absPath);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    return sendText(res, 400, 'path traversal blocked');
  }
  try {
    const data = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch (e) {
    if (e.code === 'ENOENT') return sendText(res, 404, 'not found');
    throw e;
  }
}

async function readWatchesJson() {
  try {
    const text = await fs.readFile(WATCHES_JSON, 'utf-8');
    return JSON.parse(text);
  } catch (e) {
    if (e.code === 'ENOENT') {
      throw Object.assign(new Error('watches.json missing — run the importer'), { status: 503 });
    }
    throw e;
  }
}

async function listStaged() {
  let entries;
  try {
    entries = await fs.readdir(STAGING_DIR);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  const watches = await readWatchesJson();
  const bySlug = new Map(watches.map((w) => [w.slug, w]));
  const out = [];
  for (const entry of entries) {
    if (!entry.toLowerCase().endsWith('.png')) continue;
    const slug = entry.replace(/\.png$/i, '');
    if (!isSafeSlug(slug)) continue;
    const watch = bySlug.get(slug) ?? null;
    let currentExists = true;
    try {
      await fs.access(path.join(CATALOG_DIR, `${slug}.png`));
    } catch {
      currentExists = false;
    }
    out.push({
      slug,
      stagedSrc: `/images/watches/catalog/_staging/${entry}`,
      currentSrc: currentExists ? `/images/watches/catalog/${slug}.png` : null,
      watch: watch
        ? {
            brand: watch.brand,
            model: watch.model,
            reference: watch.reference,
            caseSizeMm: watch.caseSizeMm,
            movement: watch.movement,
            priceUsd: watch.priceUsd,
            status: watch.status,
          }
        : null,
    });
  }
  out.sort((a, b) => a.slug.localeCompare(b.slug));
  return out;
}

async function approveOrReject(slug, action) {
  if (!isSafeSlug(slug)) {
    throw Object.assign(new Error('invalid slug'), { status: 400 });
  }
  if (action !== 'approve' && action !== 'reject') {
    throw Object.assign(new Error('action must be "approve" or "reject"'), { status: 400 });
  }
  const stagedPath = path.join(STAGING_DIR, `${slug}.png`);
  if (!stagedPath.startsWith(STAGING_DIR + path.sep)) {
    throw Object.assign(new Error('path traversal blocked'), { status: 400 });
  }
  try {
    await fs.access(stagedPath);
  } catch {
    throw Object.assign(new Error(`staged file not found: ${slug}.png`), { status: 404 });
  }
  if (action === 'reject') {
    await fs.unlink(stagedPath);
    return { ok: true, action, slug };
  }
  const targetPath = path.join(CATALOG_DIR, `${slug}.png`);
  if (!targetPath.startsWith(CATALOG_DIR + path.sep)) {
    throw Object.assign(new Error('path traversal blocked'), { status: 400 });
  }
  await fs.rename(stagedPath, targetPath);
  return { ok: true, action, slug };
}

function runEditScript(slug, field, value) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'python3',
      [EDIT_SCRIPT, '--slug', slug, '--field', field, '--value', value],
      { cwd: REPO },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      if (code === 0) resolve({ ok: true, stdout, stderr });
      else reject(Object.assign(new Error(stderr || `edit-catalog-row.py exited ${code}`), { status: 400 }));
    });
    child.on('error', (e) => reject(Object.assign(e, { status: 500 })));
  });
}

// ---------- Batches (dated catalog uploads) ----------
// Lightweight CSV parser — Marca,Referencia,Modelo,Size,Movement,Caja,Papeles,Precio
function parseCsvLine(line) {
  // Handles fields wrapped in quotes (e.g. prices like `" $1,700.00 "`).
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (c === ',' && !inQ) {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

function normRef(r) {
  return (r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function parsePrice(s) {
  if (!s) return null;
  const cleaned = String(s).replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? Math.round(n) : null;
}

async function readCsvBatch(absPath) {
  const text = await fs.readFile(absPath, 'utf-8');
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { rows: [], header: [] };
  const header = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const fields = parseCsvLine(lines[i]).map((f) => f.trim());
    if (fields.length < 8) continue;
    const ref = fields[1];
    if (!ref) continue; // skip empty refs (placeholder rows like the Hublot blank)
    rows.push({
      brand: fields[0],
      ref,
      normRef: normRef(ref),
      model: fields[2],
      size: fields[3],
      movement: fields[4],
      caja: fields[5],
      papeles: fields[6],
      price: parsePrice(fields[7]),
    });
  }
  return { rows, header };
}

function isLikelyCsvFile(name) {
  // Skip backups, PDFs, dotfiles
  if (name.startsWith('.')) return false;
  if (name.endsWith('.pdf') || name.endsWith('.pdf.pdf')) return false;
  if (name.includes('.bak.') || name.endsWith('.bak') || name.endsWith('.superseded')) return false;
  return true;
}

// Try to extract a calendar date from the filename. Handles the patterns we've seen:
//   "CATALOGO RELOJES 5.21.2026"        -> 2026-05-21 (M.D.YYYY)
//   "CATALOGO RELOJES 5-21-2026"        -> 2026-05-21 (M-D-YYYY)
//   "CATALOGO RELOJES 2026-05-21"       -> 2026-05-21 (ISO)
//   "CATALOGO MAYO 2026"                -> 2026-05-01 (Spanish month, no day)
//   "CATALOGO RELOJES(Hoja1)Abril29"    -> assumes current year, Spanish month + day
// Returns {iso, label, precision: 'day'|'month'|null} or null if unparseable.
const SPANISH_MONTHS = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};
const MONTH_NAMES_ES = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function pad2(n) { return String(n).padStart(2, '0'); }

function parseDateFromName(name) {
  const lower = name.toLowerCase();

  // ISO yyyy-mm-dd
  let m = lower.match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { iso: `${y}-${pad2(mo)}-${pad2(d)}`, label: `${MONTH_NAMES_ES[mo]} ${d}, ${y}`, precision: 'day' };
    }
  }
  // M.D.YYYY or M-D-YYYY (US-style) — if the first number is invalid as month,
  // retry as D.M.YYYY (Panama / international convention).
  m = lower.match(/(\d{1,2})[.\-/](\d{1,2})[.\-/](20\d{2})/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    // First try M.D.YYYY
    if (a >= 1 && a <= 12 && b >= 1 && b <= 31) {
      return { iso: `${y}-${pad2(a)}-${pad2(b)}`, label: `${MONTH_NAMES_ES[a]} ${b}, ${y}`, precision: 'day' };
    }
    // Fallback: D.M.YYYY (e.g. "24.5.2026" → May 24, 2026)
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) {
      return { iso: `${y}-${pad2(b)}-${pad2(a)}`, label: `${MONTH_NAMES_ES[b]} ${a}, ${y}`, precision: 'day' };
    }
  }
  // Spanish month + year only (no day): "MAYO 2026" — try BEFORE the day pattern so
  // we don't greedily parse the year digits as a day.
  m = lower.match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(20\d{2})(?!\d)/);
  if (m) {
    const mo = SPANISH_MONTHS[m[1]];
    const y = +m[2];
    return { iso: `${y}-${pad2(mo)}-01`, label: `${MONTH_NAMES_ES[mo]} ${y}`, precision: 'month' };
  }
  // Spanish month + 2-digit day, optionally followed by year (e.g. "Abril29", "Mayo 21 2026")
  // (?!\d) on the day prevents catching the first 2 digits of a 4-digit year as the day.
  m = lower.match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s*(\d{1,2})(?!\d)(?:\s*(20\d{2}))?/);
  if (m) {
    const mo = SPANISH_MONTHS[m[1]];
    const d = +m[2];
    const y = m[3] ? +m[3] : new Date().getFullYear();
    if (d >= 1 && d <= 31) {
      return { iso: `${y}-${pad2(mo)}-${pad2(d)}`, label: `${MONTH_NAMES_ES[mo]} ${d}, ${y}`, precision: 'day' };
    }
  }
  // Fallback: bare year-only — unlikely but keep for safety.
  m = lower.match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s*(20\d{2})/);
  if (m) {
    const mo = SPANISH_MONTHS[m[1]];
    const y = +m[2];
    return { iso: `${y}-${pad2(mo)}-01`, label: `${MONTH_NAMES_ES[mo]} ${y}`, precision: 'month' };
  }
  return null;
}

// Recursively walk CATALOGS_DIR up to maxDepth, returning ABSOLUTE file paths.
// Catalog batches may live in subdirectories (e.g. `mayo 24/CATALOGO RELOJES …`)
// for organization. Max depth 3 is plenty and bounds the worst case.
async function walkCatalogsDir(maxDepth = 3) {
  const out = [];
  async function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    for (const entry of entries) {
      // Skip hidden dirs/files at every depth
      if (entry.name.startsWith('.')) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(abs, depth + 1);
      } else if (entry.isFile()) {
        out.push(abs);
      }
    }
  }
  await walk(CATALOGS_DIR, 0);
  return out;
}

async function listBatchesMetadata() {
  let files;
  try {
    files = await walkCatalogsDir();
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  // Bucket files by directory so each batch can find sibling PDFs in O(1).
  const byDir = new Map();
  for (const abs of files) {
    const dir = path.dirname(abs);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(abs);
  }

  const out = [];
  for (const abs of files) {
    const basename = path.basename(abs);
    if (!isLikelyCsvFile(basename)) continue;
    const stat = await fs.stat(abs);
    if (!stat.isFile()) continue;
    const relPath = path.relative(CATALOGS_DIR, abs);
    const parsedDate = parseDateFromName(basename);
    // Find an adjacent PDF (sibling file with .pdf extension). First match wins —
    // each batch dir is expected to hold at most one catalog PDF.
    const siblings = byDir.get(path.dirname(abs)) || [];
    const pdfAbs = siblings.find((s) => s.toLowerCase().endsWith('.pdf'));
    const pdf = pdfAbs ? path.relative(CATALOGS_DIR, pdfAbs) : null;
    out.push({
      name: relPath, // relative path; may include `/` for subdir-organized batches
      mtime: stat.mtimeMs,
      size: stat.size,
      parsedDate, // {iso, label, precision} or null
      // Sort key: parsed date if available, else mtime. ISO format sorts lexicographically.
      sortKey: parsedDate ? parsedDate.iso : new Date(stat.mtimeMs).toISOString().slice(0, 10),
      pdf, // relative path to adjacent PDF or null — set up for the cross-reference workflow
    });
  }
  // Newest first: by sortKey desc, fallback to mtime desc when keys equal
  out.sort((a, b) => {
    if (a.sortKey !== b.sortKey) return a.sortKey < b.sortKey ? 1 : -1;
    return b.mtime - a.mtime;
  });
  // Mark active = newest
  out.forEach((b, i) => { b.active = i === 0; });
  return out;
}

function diffBatches(prevRows, nextRows) {
  const prevByRef = new Map(prevRows.map((r) => [r.normRef, r]));
  const nextByRef = new Map(nextRows.map((r) => [r.normRef, r]));
  const added = [];
  const removed = [];
  const changed = [];
  for (const [ref, next] of nextByRef) {
    const prev = prevByRef.get(ref);
    if (!prev) { added.push(next); continue; }
    const diffs = [];
    for (const f of ['brand', 'model', 'size', 'movement', 'caja', 'papeles', 'price']) {
      const a = String(prev[f] ?? '').trim();
      const b = String(next[f] ?? '').trim();
      if (a !== b) diffs.push({ field: f, from: prev[f], to: next[f] });
    }
    if (diffs.length) changed.push({ prev, next, diffs });
  }
  for (const [ref, prev] of prevByRef) {
    if (!nextByRef.has(ref)) removed.push(prev);
  }
  return { added, removed, changed };
}

async function handleBatchesList() {
  const meta = await listBatchesMetadata();
  // Also include row counts for the dashboard view
  const enriched = [];
  for (const m of meta) {
    try {
      const { rows } = await readCsvBatch(path.join(CATALOGS_DIR, m.name));
      enriched.push({ ...m, count: rows.length });
    } catch {
      enriched.push({ ...m, count: null, error: 'parse failed' });
    }
  }
  return enriched;
}

async function handleBatchDetail(name) {
  // `name` is a CATALOGS_DIR-relative path; may include `/` for subdir batches
  // (e.g. `mayo 24/CATALOGO RELOJES 24.5.2026`). Reject `..` segments and
  // absolute paths; verify the resolved abs stays inside CATALOGS_DIR.
  if (typeof name !== 'string' || !name || name.includes('..') || path.isAbsolute(name)) {
    throw Object.assign(new Error('invalid batch name'), { status: 400 });
  }
  if (!isLikelyCsvFile(path.basename(name))) {
    throw Object.assign(new Error('invalid batch name'), { status: 400 });
  }
  const abs = path.join(CATALOGS_DIR, name);
  const resolved = path.resolve(abs);
  if (!resolved.startsWith(CATALOGS_DIR + path.sep)) {
    throw Object.assign(new Error('path traversal blocked'), { status: 400 });
  }
  let stat;
  try { stat = await fs.stat(abs); }
  catch { throw Object.assign(new Error('batch not found'), { status: 404 }); }
  if (!stat.isFile()) throw Object.assign(new Error('not a file'), { status: 400 });

  const meta = await listBatchesMetadata();
  const idx = meta.findIndex((b) => b.name === name);
  const previous = idx >= 0 && idx + 1 < meta.length ? meta[idx + 1] : null;
  const pdf = idx >= 0 ? meta[idx].pdf : null;
  const { rows, header } = await readCsvBatch(abs);
  let diff = null;
  if (previous) {
    const { rows: prevRows } = await readCsvBatch(path.join(CATALOGS_DIR, previous.name));
    diff = diffBatches(prevRows, rows);
  }
  return {
    name,
    mtime: stat.mtimeMs,
    size: stat.size,
    active: idx === 0,
    previous: previous ? previous.name : null,
    pdf, // relative path to adjacent PDF or null
    count: rows.length,
    header,
    rows,
    diff,
  };
}

// ---- Cross-reference (PDF↔CSV) helpers ----

// One report per batch CSV. Sanitize the relative path into a filesystem-safe id.
function xrefReportPathForBatch(batchName) {
  const sanitized = batchName.replace(/[^a-zA-Z0-9._-]+/g, '_');
  return path.join(XREF_REPORTS_DIR, `${sanitized}.json`);
}

async function readXrefReport(batchName) {
  const p = xrefReportPathForBatch(batchName);
  try {
    const text = await fs.readFile(p, 'utf-8');
    return JSON.parse(text);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

async function runExtractPdf(batchName) {
  // batchName is a CATALOGS_DIR-relative path. The adjacent PDF must already
  // be exposed via the batch metadata (Piece A).
  const meta = await listBatchesMetadata();
  const batch = meta.find((b) => b.name === batchName);
  if (!batch) {
    throw Object.assign(new Error('batch not found'), { status: 404 });
  }
  if (!batch.pdf) {
    throw Object.assign(new Error('batch has no adjacent PDF; drop one in the batch dir and refresh'), { status: 400 });
  }
  await fs.mkdir(XREF_REPORTS_DIR, { recursive: true });
  const reportPath = xrefReportPathForBatch(batchName);
  const csvAbs = path.join(CATALOGS_DIR, batchName);
  const pdfAbs = path.join(CATALOGS_DIR, batch.pdf);

  return new Promise((resolve, reject) => {
    const child = spawn(
      'python3',
      [EXTRACT_PDF_SCRIPT, '--pdf', pdfAbs, '--csv', csvAbs, '--report', reportPath],
      { cwd: REPO },
    );
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', async (code) => {
      if (code !== 0) {
        return reject(Object.assign(new Error(stderr || `extract-pdf-photos.py exited ${code}`), { status: 500 }));
      }
      try {
        const report = JSON.parse(await fs.readFile(reportPath, 'utf-8'));
        resolve({ ok: true, log: stderr, report });
      } catch (e) {
        reject(Object.assign(e, { status: 500 }));
      }
    });
    child.on('error', (e) => reject(Object.assign(e, { status: 500 })));
  });
}

function parseDataUrl(dataUrl) {
  // data:image/jpeg;base64,/9j/4AAQ...
  const m = /^data:([^;,]+)(?:;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) throw Object.assign(new Error('expected data: URL with base64 payload'), { status: 400 });
  const mime = m[1];
  if (!ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p))) {
    throw Object.assign(new Error(`unsupported mime: ${mime}`), { status: 415 });
  }
  let buf;
  try {
    buf = Buffer.from(m[2], 'base64');
  } catch {
    throw Object.assign(new Error('invalid base64 payload'), { status: 400 });
  }
  if (buf.length === 0) throw Object.assign(new Error('empty file'), { status: 400 });
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw Object.assign(new Error(`file exceeds ${MAX_UPLOAD_BYTES} bytes`), { status: 413 });
  }
  // pick extension from mime
  const ext = mime === 'image/png' ? '.png'
    : mime === 'image/webp' ? '.webp'
    : mime.startsWith('image/heic') || mime.startsWith('image/heif') ? '.heic'
    : '.jpg';
  return { buf, ext, mime };
}

function runProcessPhoto(srcPath, dstPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'python3',
      [PROCESS_PHOTO_SCRIPT, '--input', srcPath, '--output', dstPath],
      { cwd: REPO },
    );
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      if (code === 0) resolve({ ok: true, stderr });
      else reject(Object.assign(new Error(stderr || `process-photo.py exited ${code}`), { status: 500 }));
    });
    child.on('error', (e) => reject(Object.assign(e, { status: 500 })));
  });
}

async function uploadPhoto(body) {
  const { slug, dataUrl } = body ?? {};
  if (!isSafeSlug(slug)) {
    throw Object.assign(new Error('invalid slug'), { status: 400 });
  }
  if (typeof dataUrl !== 'string') {
    throw Object.assign(new Error('dataUrl required'), { status: 400 });
  }
  const { buf, ext } = parseDataUrl(dataUrl);
  await fs.mkdir(UPLOAD_TMP_DIR, { recursive: true });
  const stamp = Date.now().toString(36);
  const tmpPath = path.join(UPLOAD_TMP_DIR, `${slug}-${stamp}${ext}`);
  if (!tmpPath.startsWith(UPLOAD_TMP_DIR + path.sep)) {
    throw Object.assign(new Error('path traversal blocked'), { status: 400 });
  }
  await fs.writeFile(tmpPath, buf);
  const stagedPath = path.join(STAGING_DIR, `${slug}.png`);
  if (!stagedPath.startsWith(STAGING_DIR + path.sep)) {
    throw Object.assign(new Error('path traversal blocked'), { status: 400 });
  }
  await fs.mkdir(STAGING_DIR, { recursive: true });
  try {
    const { stderr } = await runProcessPhoto(tmpPath, stagedPath);
    // Best-effort cleanup of the raw upload; not critical if it fails
    fs.unlink(tmpPath).catch(() => {});
    return { ok: true, slug, stagedSrc: `/images/watches/catalog/_staging/${slug}.png`, log: stderr };
  } catch (e) {
    // Leave the raw upload around for debugging on failure
    throw e;
  }
}

function runRotate(slug, direction) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'python3',
      [ROTATE_SCRIPT, '--slug', slug, '--direction', direction],
      { cwd: REPO },
    );
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => {
      if (code === 0) resolve({ ok: true, log: stderr });
      else reject(Object.assign(new Error(stderr || `rotate-staged.py exited ${code}`), { status: 400 }));
    });
    child.on('error', (e) => reject(Object.assign(e, { status: 500 })));
  });
}

async function rotateStaged(body) {
  const { slug, direction } = body ?? {};
  if (!isSafeSlug(slug)) {
    throw Object.assign(new Error('invalid slug'), { status: 400 });
  }
  if (!['left', 'right', 'flip'].includes(direction)) {
    throw Object.assign(new Error('direction must be left, right, or flip'), { status: 400 });
  }
  return await runRotate(slug, direction);
}

async function readIssues() {
  try {
    const text = await fs.readFile(ISSUES_FILE, 'utf-8');
    const parsed = JSON.parse(text);
    return parsed && typeof parsed.issues === 'object' && parsed.issues
      ? parsed
      : { _doc: 'Per-slug issue flags from the phone.', issues: {} };
  } catch (e) {
    if (e.code === 'ENOENT') {
      return { _doc: 'Per-slug issue flags from the phone.', issues: {} };
    }
    throw e;
  }
}

async function writeIssues(payload) {
  const out = JSON.stringify(payload, null, 2) + '\n';
  await fs.writeFile(ISSUES_FILE, out, 'utf-8');
}

async function flagIssue(slug, body) {
  if (!isSafeSlug(slug)) {
    throw Object.assign(new Error('invalid slug'), { status: 400 });
  }
  const note = (body && typeof body.note === 'string') ? body.note.trim() : '';
  if (!note) {
    throw Object.assign(new Error('note required (non-empty string)'), { status: 400 });
  }
  if (note.length > 2000) {
    throw Object.assign(new Error('note too long (max 2000 chars)'), { status: 400 });
  }
  // Verify slug exists in catalog (avoid orphan flags)
  const watches = await readWatchesJson();
  if (!watches.some((w) => w.slug === slug)) {
    throw Object.assign(new Error(`unknown slug: ${slug}`), { status: 404 });
  }
  const store = await readIssues();
  store.issues[slug] = { note, flaggedAt: new Date().toISOString() };
  await writeIssues(store);
  return { ok: true, slug, issue: store.issues[slug] };
}

async function clearIssue(slug) {
  if (!isSafeSlug(slug)) {
    throw Object.assign(new Error('invalid slug'), { status: 400 });
  }
  const store = await readIssues();
  if (slug in store.issues) {
    delete store.issues[slug];
    await writeIssues(store);
    return { ok: true, slug, cleared: true };
  }
  return { ok: true, slug, cleared: false };
}

async function editWatch(slug, body) {
  if (!isSafeSlug(slug)) {
    throw Object.assign(new Error('invalid slug'), { status: 400 });
  }
  const { field, value } = body ?? {};
  if (!ALLOWED_FIELDS.has(field)) {
    throw Object.assign(new Error(`field must be one of: ${[...ALLOWED_FIELDS].join(', ')}`), { status: 400 });
  }
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) {
    throw Object.assign(new Error('value must be a non-empty string ≤64 chars'), { status: 400 });
  }
  return await runEditScript(slug, field, value);
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const { pathname } = url;
  const method = req.method ?? 'GET';

  // ---- API ----
  if (pathname === '/api/watches' && method === 'GET') {
    return sendJson(res, 200, await readWatchesJson());
  }
  if (pathname === '/api/staged' && method === 'GET') {
    return sendJson(res, 200, await listStaged());
  }
  if (pathname === '/api/staged' && method === 'POST') {
    const body = await readBody(req);
    return sendJson(res, 200, await approveOrReject(body.slug, body.action));
  }
  if (pathname === '/api/upload' && method === 'POST') {
    // Allow larger body for image uploads (MAX_UPLOAD_BYTES bytes raw → ~33% bigger base64)
    const body = await readBody(req, MAX_UPLOAD_BYTES * 2);
    return sendJson(res, 200, await uploadPhoto(body));
  }
  if (pathname === '/api/staged/rotate' && method === 'POST') {
    const body = await readBody(req);
    return sendJson(res, 200, await rotateStaged(body));
  }
  if (pathname === '/api/batches' && method === 'GET') {
    return sendJson(res, 200, await handleBatchesList());
  }
  // Order matters: more specific routes (with action suffixes) before the generic one.
  const xrefGet = pathname.match(/^\/api\/batches\/(.+)\/xref$/);
  if (xrefGet && method === 'GET') {
    const batchName = decodeURIComponent(xrefGet[1]);
    const report = await readXrefReport(batchName);
    return sendJson(res, report ? 200 : 404, report ?? { error: 'no report yet — run /extract first' });
  }
  const extractPost = pathname.match(/^\/api\/batches\/(.+)\/extract$/);
  if (extractPost && method === 'POST') {
    const batchName = decodeURIComponent(extractPost[1]);
    const result = await runExtractPdf(batchName);
    return sendJson(res, 200, result);
  }
  const batchMatch = pathname.match(/^\/api\/batches\/(.+)$/);
  if (batchMatch && method === 'GET') {
    return sendJson(res, 200, await handleBatchDetail(decodeURIComponent(batchMatch[1])));
  }
  if (pathname === '/api/issues' && method === 'GET') {
    return sendJson(res, 200, await readIssues());
  }
  const issueMatch = pathname.match(/^\/api\/issues\/([^/]+)$/);
  if (issueMatch && method === 'POST') {
    const slug = decodeURIComponent(issueMatch[1]);
    const body = await readBody(req);
    return sendJson(res, 200, await flagIssue(slug, body));
  }
  if (issueMatch && method === 'DELETE') {
    const slug = decodeURIComponent(issueMatch[1]);
    return sendJson(res, 200, await clearIssue(slug));
  }
  const editMatch = pathname.match(/^\/api\/watches\/([^/]+)$/);
  if (editMatch && method === 'POST') {
    const slug = decodeURIComponent(editMatch[1]);
    const body = await readBody(req);
    return sendJson(res, 200, await editWatch(slug, body));
  }

  // ---- Static: catalog photos (both live + staging) ----
  if (pathname.startsWith('/images/watches/catalog/')) {
    const rel = pathname.slice('/images/watches/catalog/'.length);
    const abs = path.join(CATALOG_DIR, rel);
    return serveStaticFile(res, abs, CATALOG_DIR);
  }

  // ---- Static: admin UI ----
  if (pathname === '/' || pathname === '/index.html') {
    return serveStaticFile(res, path.join(UI_DIR, 'index.html'), UI_DIR);
  }
  if (pathname === '/app.js' || pathname === '/style.css') {
    return serveStaticFile(res, path.join(UI_DIR, pathname.slice(1)), UI_DIR);
  }

  sendText(res, 404, 'not found');
}

const server = createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (e) {
    const status = e.status ?? 500;
    console.error(`[${req.method} ${req.url}] ${status}: ${e.message}`);
    if (!res.headersSent) sendJson(res, status, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  const lanIps = getLanIps();
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Panama Treasures admin running on port ${PORT}`);
  console.log(`${'='.repeat(60)}`);
  console.log(`  Local:    http://localhost:${PORT}/`);
  if (lanIps.length > 0) {
    console.log(`  Phone:    http://${lanIps[0]}:${PORT}/   ← scan on phone (same Wi-Fi)`);
    if (lanIps.length > 1) {
      console.log(`            (other interfaces: ${lanIps.slice(1).join(', ')})`);
    }
  }
  console.log(`  Bound to ${HOST} — LAN reachable, NOT internet-exposed.`);
  console.log(`  macOS may prompt once to allow incoming connections — click Allow.`);
  console.log(`  Ctrl+C to stop.\n`);
});
