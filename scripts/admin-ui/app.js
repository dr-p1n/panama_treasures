// Panama Treasures admin UI — vanilla JS SPA, no build step.

const state = {
  watches: [],       // from GET /api/watches
  staged: [],        // from GET /api/staged
  batches: [],       // from GET /api/batches
  activeBatch: null, // selected batch detail, from GET /api/batches/:name
  selectedBatchName: null,
  issues: {},        // slug -> {note, flaggedAt}, from GET /api/issues
  activeTab: 'batches',
  gridFilter: { search: '', status: 'all', brand: 'all', flagged: false },
};

// ---------- API ----------
async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  let body;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = (body && body.error) || `${res.status} ${res.statusText}`;
    throw new Error(msg);
  }
  return body;
}

async function loadAll() {
  try {
    const [watches, staged, batches, issuesPayload] = await Promise.all([
      api('/api/watches'),
      api('/api/staged'),
      api('/api/batches'),
      api('/api/issues'),
    ]);
    state.watches = watches;
    state.staged = staged;
    state.batches = batches;
    state.issues = (issuesPayload && issuesPayload.issues) || {};
    // Default selection: the active (newest) batch
    if (!state.selectedBatchName && batches.length > 0) {
      state.selectedBatchName = batches[0].name;
    }
    if (state.selectedBatchName) {
      try {
        state.activeBatch = await api(`/api/batches/${encodeURIComponent(state.selectedBatchName)}`);
      } catch (e) {
        state.activeBatch = null;
      }
    }
    renderActive();
  } catch (e) {
    toast(`Load failed: ${e.message}`, 'error');
  }
}

// ---------- Toast ----------
let toastTimer = null;
function toast(msg, kind = 'info') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

// ---------- Tabs ----------
function setActiveTab(name) {
  state.activeTab = name;
  for (const btn of document.querySelectorAll('.tab')) {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === name));
  }
  for (const panel of document.querySelectorAll('.tab-panel')) {
    panel.hidden = panel.id !== `tab-${name}`;
  }
  renderActive();
}

function renderActive() {
  if (state.activeTab === 'batches') renderBatches();
  else if (state.activeTab === 'review') renderReview();
  else if (state.activeTab === 'grid') renderGrid();
  else if (state.activeTab === 'edit') renderEdit();
}

// ---------- Helpers ----------
const fmtPrice = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 0 })}`;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'onclick') node.onclick = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v != null && v !== false) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

function photoFrame(src, label) {
  if (!src) {
    return el('div', { class: 'photo-frame no-photo' }, el('span', { class: 'photo-label' }, label), '(no photo)');
  }
  return el('div', { class: 'photo-frame' },
    el('span', { class: 'photo-label' }, label),
    el('img', { src, alt: label, loading: 'lazy' }),
  );
}

// ---------- Batches tab ----------
function fmtDate(ms) {
  const d = new Date(ms);
  return d.toISOString().slice(0, 10) + ' ' + d.toTimeString().slice(0, 5);
}

function renderBatches() {
  const panel = document.getElementById('tab-batches');
  panel.replaceChildren();

  if (!state.batches.length) {
    panel.appendChild(el('div', { class: 'panel-empty' }, 'No batches found in catalogo mayo/.'));
    return;
  }

  // ---- Batch picker (left rail) + Detail (right) ----
  const layout = el('div', { class: 'batches-layout' });

  const rail = el('div', { class: 'batch-rail' });
  rail.appendChild(el('h3', { class: 'batch-rail-title' }, 'Catalog batches'));
  for (const b of state.batches) {
    const item = el('button', { class: 'batch-rail-item' + (b.name === state.selectedBatchName ? ' active' : '') });
    const dateLabel = b.parsedDate ? b.parsedDate.label : '(date in filename not parsed)';
    item.append(
      el('div', { class: 'batch-rail-date' },
        b.active ? el('span', { class: 'badge-active' }, 'ACTIVE') : null,
        ' ', dateLabel,
      ),
      el('div', { class: 'batch-rail-name' }, b.name),
      el('div', { class: 'batch-rail-meta' },
        'exported ', fmtDate(b.mtime), ' · ', `${b.count} rows`,
      ),
    );
    item.onclick = async () => {
      state.selectedBatchName = b.name;
      try {
        state.activeBatch = await api(`/api/batches/${encodeURIComponent(b.name)}`);
      } catch (e) {
        toast(`Load batch failed: ${e.message}`, 'error');
        return;
      }
      renderBatches();
    };
    rail.appendChild(item);
  }
  layout.appendChild(rail);

  const main = el('div', { class: 'batch-main' });
  const batch = state.activeBatch;
  if (!batch) {
    main.appendChild(el('div', { class: 'panel-empty' }, 'Pick a batch from the left.'));
    layout.appendChild(main);
    panel.appendChild(layout);
    return;
  }

  // Header: batch name + active/previous
  const header = el('div', { class: 'batch-header' });
  const headerDate = batch.parsedDate ? batch.parsedDate.label : '(date not in filename)';
  header.append(
    el('h2', {}, headerDate),
    el('div', { class: 'batch-filename' }, batch.name),
    el('div', { class: 'batch-header-meta' },
      batch.active ? el('span', { class: 'badge-active' }, 'ACTIVE') : el('span', { class: 'badge-old' }, 'HISTORICAL'),
      ' · exported ', fmtDate(batch.mtime),
      ' · ', `${batch.count} rows`,
      batch.previous ? ` · previous: ${batch.previous}` : ' · (first batch)',
    ),
    batch.pdf
      ? el('div', { class: 'batch-pdf-line' },
          el('span', { class: 'pdf-icon' }, '📄'),
          ' Canva PDF: ',
          el('code', {}, batch.pdf),
          el('span', { class: 'badge-pdf' }, 'cross-ref available'),
        )
      : el('div', { class: 'batch-pdf-line batch-pdf-missing' },
          el('span', { class: 'pdf-icon' }, '📄'),
          ' No adjacent PDF (drop one in the same folder for cross-reference)',
        ),
  );
  main.appendChild(header);

  // Diff section
  if (batch.diff) {
    const { added, removed, changed } = batch.diff;
    const diffWrap = el('section', { class: 'batch-diff' });
    diffWrap.appendChild(el('h3', {}, 'Changes vs previous batch'));

    const summary = el('div', { class: 'diff-summary' });
    summary.append(
      el('span', { class: 'diff-chip added' }, `${added.length} added`),
      el('span', { class: 'diff-chip removed' }, `${removed.length} removed`),
      el('span', { class: 'diff-chip changed' }, `${changed.length} changed`),
    );
    diffWrap.appendChild(summary);

    if (added.length === 0 && removed.length === 0 && changed.length === 0) {
      diffWrap.appendChild(el('p', { class: 'panel-hint' }, 'No row-level differences (batch may be a re-upload of the prior catalog).'));
    }

    if (added.length) {
      diffWrap.appendChild(el('h4', {}, '+ Added in this batch'));
      diffWrap.appendChild(diffList(added, 'added'));
    }
    if (removed.length) {
      diffWrap.appendChild(el('h4', {}, '- Removed in this batch'));
      diffWrap.appendChild(diffList(removed, 'removed'));
    }
    if (changed.length) {
      diffWrap.appendChild(el('h4', {}, '~ Changed in this batch'));
      const list = el('div', { class: 'diff-list' });
      for (const c of changed) {
        const card = el('div', { class: 'diff-row changed' });
        card.append(
          el('div', { class: 'diff-row-title' }, `${c.next.brand} ${c.next.model} · ${c.next.ref}`),
          el('div', { class: 'diff-row-fields' },
            ...c.diffs.map((d) => el('div', { class: 'diff-field' },
              el('span', { class: 'diff-field-name' }, d.field),
              el('span', { class: 'diff-field-arrow' }, ' '),
              el('span', { class: 'diff-field-from' }, String(d.from ?? '∅')),
              el('span', { class: 'diff-field-arrow' }, ' → '),
              el('span', { class: 'diff-field-to' }, String(d.to ?? '∅')),
            )),
          ),
        );
        list.appendChild(card);
      }
      diffWrap.appendChild(list);
    }
    main.appendChild(diffWrap);
  } else {
    main.appendChild(el('p', { class: 'panel-hint' }, 'This is the first catalog on record — no previous batch to diff against.'));
  }

  // ---- Cross-reference section (Piece D) ----
  if (batch.pdf) {
    const xrefWrap = el('section', { class: 'batch-xref' });
    xrefWrap.appendChild(el('h3', {}, 'Canva PDF cross-reference'));
    xrefWrap.appendChild(el('p', { class: 'panel-hint' },
      'Match every CSV row against its Canva PDF page, extract the watch photo, ',
      'and flag discrepancies (price/size/movement mismatches). ',
      'Photos that pass land in ', el('code', {}, '_staging/'), ' for one-click approval.',
    ));

    const xrefStatus = el('div', { class: 'xref-status' });
    const extractBtn = el('button', { class: 'btn btn-primary' }, '🔍 Extract photos + cross-reference');
    extractBtn.style.padding = '10px 20px';
    extractBtn.onclick = () => handleExtract(batch.name, extractBtn, xrefStatus, xrefBody);

    const refreshBtn = el('button', { class: 'btn' }, '↻ Reload latest report');
    refreshBtn.style.padding = '10px 20px';
    refreshBtn.style.marginLeft = '8px';
    refreshBtn.onclick = async () => {
      try {
        const r = await api(`/api/batches/${encodeURIComponent(batch.name)}/xref`);
        state.xrefReport = r;
        renderXrefBody(xrefBody, r);
        xrefStatus.textContent = `Last extracted: ${r.extracted_at}`;
      } catch (e) {
        toast(`No report yet — click Extract`, 'info');
      }
    };

    const xrefControls = el('div', { class: 'xref-controls' }, extractBtn, refreshBtn, xrefStatus);
    xrefWrap.appendChild(xrefControls);

    const xrefBody = el('div', { class: 'xref-body' });
    xrefWrap.appendChild(xrefBody);
    main.appendChild(xrefWrap);

    // Try to load any existing report on first render
    api(`/api/batches/${encodeURIComponent(batch.name)}/xref`).then((r) => {
      state.xrefReport = r;
      renderXrefBody(xrefBody, r);
      xrefStatus.textContent = `Last extracted: ${r.extracted_at}`;
    }).catch(() => {
      xrefBody.appendChild(el('p', { class: 'panel-hint xref-empty' },
        'No cross-reference report yet. Click ',
        el('strong', {}, 'Extract'),
        ' to dump the PDF photos, match them to CSV rows, and surface any field discrepancies. This takes about 5-15 minutes the first time.',
      ));
    });
  }

  // Full row listing (collapsible)
  const fullWrap = el('details', { class: 'batch-rows' });
  fullWrap.appendChild(el('summary', {}, `All ${batch.rows.length} rows in this batch`));
  const rowsList = el('div', { class: 'diff-list' });
  for (const r of batch.rows) {
    const row = el('div', { class: 'diff-row' });
    row.append(
      el('div', { class: 'diff-row-title' }, `${r.brand} ${r.model}`),
      el('div', { class: 'diff-row-fields' },
        `ref ${r.ref} · ${r.size}mm · ${r.movement} · box ${r.caja} · papers ${r.papeles} · $${r.price ?? '?'}`,
      ),
    );
    rowsList.appendChild(row);
  }
  fullWrap.appendChild(rowsList);
  main.appendChild(fullWrap);

  layout.appendChild(main);
  panel.appendChild(layout);
}

// ---------- Cross-reference (PDF↔CSV) ----------

async function handleExtract(batchName, button, statusEl, bodyEl) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = '⏳ Extracting… (this can take several minutes)';
  statusEl.textContent = 'Running pdftotext + pdfimages + rembg pipeline. Safe to leave tab.';
  try {
    const result = await api(`/api/batches/${encodeURIComponent(batchName)}/extract`, { method: 'POST' });
    state.xrefReport = result.report;
    renderXrefBody(bodyEl, result.report);
    const pr = result.report.photo_results || { staged: 0, failed: 0, no_image: 0 };
    statusEl.textContent = `Done at ${result.report.extracted_at} — ${pr.staged} photos staged, ${pr.failed} failed, ${pr.no_image} pages without an image.`;
    toast(`Extract complete: ${pr.staged} photos staged`, 'success');
  } catch (e) {
    statusEl.textContent = `Extract failed: ${e.message}`;
    toast(`Extract failed: ${e.message}`, 'error');
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function renderXrefBody(bodyEl, report) {
  bodyEl.replaceChildren();
  if (!report || !report.matches) {
    bodyEl.appendChild(el('p', { class: 'panel-hint' }, 'Report unavailable.'));
    return;
  }
  const matches = report.matches;
  const cleanCount = matches.filter((m) => !m.discrepancies.length && m.staged_png).length;
  const discrepancyCount = matches.filter((m) => m.discrepancies.length).length;
  const missingPhotos = matches.filter((m) => !m.staged_png).length;

  const summary = el('div', { class: 'xref-summary' });
  summary.append(
    el('span', { class: 'diff-chip added' }, `${cleanCount} clean`),
    el('span', { class: 'diff-chip changed' }, `${discrepancyCount} discrepancies`),
    el('span', { class: 'diff-chip removed' }, `${missingPhotos} no photo`),
    el('span', { class: 'diff-chip' }, `${report.unmatched_pdf.length} PDF refs not in CSV`),
    el('span', { class: 'diff-chip' }, `${report.unmatched_csv.length} CSV refs not in PDF`),
  );
  bodyEl.appendChild(summary);

  // Bulk approve: only the clean ones (no discrepancies + photo staged).
  // Discrepancies require human eyeballs; missing photos can't be approved.
  if (cleanCount > 0) {
    const bulkBar = el('div', { class: 'xref-bulk-bar' });
    const bulkBtn = el('button', { class: 'btn btn-approve' },
      `✓ Approve all ${cleanCount} clean photos in one click`);
    bulkBtn.style.padding = '10px 20px';
    bulkBtn.onclick = () => handleBulkApprove(bodyEl, report, bulkBtn);
    bulkBar.append(
      bulkBtn,
      el('span', { class: 'xref-status' },
        `Skips ${discrepancyCount} with field mismatches (manual review) and ${missingPhotos} without photos.`),
    );
    bodyEl.appendChild(bulkBar);
  }

  // Card grid: one per matched watch
  const grid = el('div', { class: 'xref-grid' });
  for (const m of matches) grid.appendChild(xrefCard(m));
  bodyEl.appendChild(grid);
}

function xrefCard(match) {
  const card = el('div', { class: 'xref-card' + (match.discrepancies.length ? ' has-discrepancy' : '') });

  // Photo (left)
  const photoCol = el('div', { class: 'xref-photo' });
  if (match.staged_png) {
    photoCol.appendChild(el('img', {
      src: `/images/watches/catalog/${match.staged_png}?t=${Date.now()}`,
      alt: match.slug,
      loading: 'lazy',
    }));
  } else {
    photoCol.appendChild(el('div', { class: 'xref-photo-missing' }, '(no photo)'));
    if (match.staged_reason) {
      photoCol.appendChild(el('div', { class: 'xref-photo-reason' }, match.staged_reason));
    }
  }
  card.appendChild(photoCol);

  // CSV side (middle)
  const csvCol = el('div', { class: 'xref-side xref-csv' });
  csvCol.append(
    el('h5', {}, 'CSV (source of truth)'),
    el('div', { class: 'kv' },
      el('div', { class: 'k' }, 'Brand'), el('div', { class: 'v' }, match.csv.brand),
      el('div', { class: 'k' }, 'Model'), el('div', { class: 'v' }, match.csv.model),
      el('div', { class: 'k' }, 'Ref'), el('div', { class: 'v' }, match.csv.reference),
      el('div', { class: 'k' }, 'Size'), el('div', { class: 'v' + fieldHl(match, 'size') }, `${match.csv.size}mm`),
      el('div', { class: 'k' }, 'Mvmt'), el('div', { class: 'v' + fieldHl(match, 'movement') }, match.csv.movement),
      el('div', { class: 'k' }, 'Price'), el('div', { class: 'v' + fieldHl(match, 'price') }, `$${match.csv.price ?? '?'}`),
      el('div', { class: 'k' }, 'Box'), el('div', { class: 'v' }, match.csv.caja),
      el('div', { class: 'k' }, 'Papers'), el('div', { class: 'v' }, match.csv.papeles),
    ),
  );
  card.appendChild(csvCol);

  // Canva side (right)
  const canvaCol = el('div', { class: 'xref-side xref-canva' });
  canvaCol.append(
    el('h5', {}, `Canva PDF (page ${match.page})`),
    el('div', { class: 'kv' },
      el('div', { class: 'k' }, 'Ref'), el('div', { class: 'v' }, match.canva.ref + (match.match_kind === 'prefix' ? ' (truncated)' : '')),
      el('div', { class: 'k' }, 'Model'), el('div', { class: 'v' }, match.canva.model || '—'),
      el('div', { class: 'k' }, 'Size'), el('div', { class: 'v' + fieldHl(match, 'size') }, match.canva.size ? `${match.canva.size}mm` : '—'),
      el('div', { class: 'k' }, 'Mvmt'), el('div', { class: 'v' + fieldHl(match, 'movement') }, match.canva.movement || '—'),
      el('div', { class: 'k' }, 'Price'), el('div', { class: 'v' + fieldHl(match, 'price') }, match.canva.price != null ? `$${match.canva.price}` : '—'),
    ),
  );
  card.appendChild(canvaCol);

  // Actions
  const actions = el('div', { class: 'xref-actions' });
  if (match.staged_png) {
    const approve = el('button', { class: 'btn btn-approve' }, 'Approve photo');
    const reject = el('button', { class: 'btn btn-reject' }, 'Reject photo');
    approve.onclick = () => handleReview(match.slug, 'approve', card, [approve, reject]);
    reject.onclick = () => handleReview(match.slug, 'reject', card, [approve, reject]);
    actions.append(approve, reject);
  }
  const editLink = el('button', { class: 'edit-link' }, 'Edit CSV row →');
  editLink.onclick = () => { state.editSlug = match.slug; setActiveTab('edit'); };
  actions.append(editLink);
  card.appendChild(actions);

  return card;
}

function fieldHl(match, fieldName) {
  return match.discrepancies.some((d) => d.field === fieldName) ? ' xref-mismatch' : '';
}

// Bulk-approve photos that pass both gates: photo extracted AND no discrepancies.
// Discrepancies need human review; missing photos can't be approved.
async function handleBulkApprove(bodyEl, report, button) {
  const targets = report.matches.filter((m) => !m.discrepancies.length && m.staged_png);
  if (!targets.length) {
    toast('No clean photos to approve', 'info');
    return;
  }
  const originalText = button.textContent;
  button.disabled = true;
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < targets.length; i++) {
    const m = targets[i];
    button.textContent = `Approving ${i + 1}/${targets.length}: ${m.slug}…`;
    try {
      await api('/api/staged', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: m.slug, action: 'approve' }),
      });
      ok++;
      // Mark the card visually
      const cards = bodyEl.querySelectorAll('.xref-card');
      const card = cards[report.matches.indexOf(m)];
      if (card) {
        card.style.opacity = '0.4';
        const stamp = el('div', { class: 'xref-approved-stamp' }, '✓ Approved');
        card.appendChild(stamp);
      }
    } catch (e) {
      fail++;
      console.error('approve failed:', m.slug, e);
    }
  }
  button.textContent = originalText;
  button.disabled = false;
  toast(`Bulk approve done: ${ok} succeeded, ${fail} failed`, fail === 0 ? 'success' : 'error');
  // Refresh staged state so the Photo Review tab updates too
  try {
    const staged = await api('/api/staged');
    state.staged = staged;
  } catch (e) { /* noop */ }
}

function diffList(rows, kind) {
  const list = el('div', { class: 'diff-list' });
  for (const r of rows) {
    const card = el('div', { class: `diff-row ${kind}` });
    card.append(
      el('div', { class: 'diff-row-title' }, `${r.brand} ${r.model} · ${r.ref}`),
      el('div', { class: 'diff-row-fields' },
        `${r.size}mm · ${r.movement} · box ${r.caja} · papers ${r.papeles} · $${r.price ?? '?'}`,
      ),
    );
    list.appendChild(card);
  }
  return list;
}

// ---------- Upload ----------
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('failed to read file'));
    r.readAsDataURL(file);
  });
}

async function uploadPhotoFor(slug, file, statusEl) {
  if (!slug) throw new Error('pick a watch first');
  if (!file) throw new Error('pick a file');
  statusEl && (statusEl.textContent = `Processing ${file.name}… (rembg can take 10-30s on first run)`);
  const dataUrl = await readFileAsDataUrl(file);
  const result = await api('/api/upload', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug, dataUrl }),
  });
  return result;
}

function uploadCard() {
  const wrap = el('div', { class: 'upload-card' });
  wrap.appendChild(el('h3', {}, 'Upload new photo'));
  wrap.appendChild(el('p', { class: 'panel-hint' },
    'Pick any source image (JPG / PNG / HEIC / WebP). Server runs rembg → alpha-sharpen → bbox-trim and drops the transparent PNG into ',
    el('code', {}, '_staging/<slug>.png'),
    '. Then it shows up below for approve / reject.',
  ));

  const slugSel = el('select', { class: 'upload-slug' });
  slugSel.appendChild(el('option', { value: '' }, '— pick a watch —'));
  const sorted = [...state.watches].sort((a, b) =>
    `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`),
  );
  for (const w of sorted) {
    slugSel.appendChild(el('option', { value: w.slug },
      `${w.brand} ${w.model} · ${w.reference} · ${w.caseSizeMm}mm · ${fmtPrice(w.priceUsd)} (${w.status})`));
  }

  const fileInput = el('input', { type: 'file', accept: 'image/*' });
  const statusEl = el('div', { class: 'upload-status' }, '');
  const uploadBtn = el('button', { class: 'btn btn-primary' }, 'Upload + Process');
  uploadBtn.onclick = async () => {
    uploadBtn.disabled = true;
    try {
      const file = fileInput.files && fileInput.files[0];
      await uploadPhotoFor(slugSel.value, file, statusEl);
      statusEl.textContent = `✓ Staged ${slugSel.value}.png — scroll down to review.`;
      toast(`Staged photo for ${slugSel.value}`, 'success');
      fileInput.value = '';
      // Refresh staged list
      const staged = await api('/api/staged');
      state.staged = staged;
      renderReview();
    } catch (e) {
      statusEl.textContent = `✗ ${e.message}`;
      toast(`Upload failed: ${e.message}`, 'error');
    } finally {
      uploadBtn.disabled = false;
    }
  };

  const row = el('div', { class: 'upload-row' }, slugSel, fileInput, uploadBtn);
  wrap.append(row, statusEl);
  return wrap;
}

// ---------- Review tab ----------
function renderReview() {
  const panel = document.getElementById('tab-review');
  panel.replaceChildren();
  panel.appendChild(uploadCard());
  const hint = el('p', { class: 'panel-hint' },
    'Or drop a pre-processed transparent PNG straight into ',
    el('code', {}, 'public/images/watches/catalog/_staging/<slug>.png'),
    '. Then Refresh.',
  );
  panel.appendChild(hint);

  if (state.staged.length === 0) {
    panel.appendChild(el('div', { class: 'panel-empty' }, 'No staged photos. Drop PNGs into ',
      el('code', {}, '_staging/'), ' and click Refresh.'));
    return;
  }

  for (const item of state.staged) {
    const card = el('div', { class: 'review-card' });
    card.appendChild(photoFrame(item.currentSrc, 'current'));

    // Staged photo with rotate controls
    const stagedWrap = el('div', { class: 'staged-with-rotate' });
    const stagedFrame = photoFrame(item.stagedSrc, 'staged');
    const rotateBar = el('div', { class: 'rotate-bar' });
    const mkRotateBtn = (label, dir, title) => {
      const b = el('button', { class: 'btn-rotate', title }, label);
      b.onclick = () => handleRotate(item.slug, dir, stagedFrame.querySelector('img'), rotateBar.querySelectorAll('button'));
      return b;
    };
    rotateBar.append(
      mkRotateBtn('↺', 'left', 'Rotate 90° left'),
      mkRotateBtn('⟲', 'flip', 'Flip 180°'),
      mkRotateBtn('↻', 'right', 'Rotate 90° right'),
    );
    stagedWrap.append(stagedFrame, rotateBar);
    card.appendChild(stagedWrap);

    const meta = el('div', { class: 'review-meta' });
    meta.appendChild(el('div', { class: 'slug' }, item.slug));
    if (item.watch) {
      meta.appendChild(el('div', { class: 'kv' },
        el('div', { class: 'k' }, 'Brand'), el('div', { class: 'v' }, item.watch.brand),
        el('div', { class: 'k' }, 'Model'), el('div', { class: 'v' }, item.watch.model),
        el('div', { class: 'k' }, 'Ref'), el('div', { class: 'v' }, item.watch.reference),
        el('div', { class: 'k' }, 'Size'), el('div', { class: 'v' }, `${item.watch.caseSizeMm}mm`),
        el('div', { class: 'k' }, 'Mvmt'), el('div', { class: 'v' }, item.watch.movement),
        el('div', { class: 'k' }, 'Price'), el('div', { class: 'v' }, fmtPrice(item.watch.priceUsd)),
        el('div', { class: 'k' }, 'Status'), el('div', { class: 'v' }, item.watch.status),
      ));
    } else {
      meta.appendChild(el('div', { class: 'kv' },
        el('div', { class: 'k' }, 'Watch'),
        el('div', { class: 'v', style: 'color: var(--danger)' }, 'slug not in catalog'),
      ));
    }
    const actions = el('div', { class: 'review-actions' });
    const approve = el('button', { class: 'btn btn-approve' }, 'Approve');
    const reject = el('button', { class: 'btn btn-reject' }, 'Reject');
    approve.onclick = () => handleReview(item.slug, 'approve', card, [approve, reject]);
    reject.onclick = () => handleReview(item.slug, 'reject', card, [approve, reject]);
    actions.append(approve, reject);
    meta.appendChild(actions);

    card.appendChild(meta);
    panel.appendChild(card);
  }
}

async function handleRotate(slug, direction, imgEl, buttons) {
  buttons.forEach((b) => (b.disabled = true));
  try {
    await api('/api/staged/rotate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug, direction }),
    });
    // Cache-bust the staged image so the new rotation shows immediately
    if (imgEl) {
      const u = new URL(imgEl.src, location.origin);
      u.searchParams.set('t', Date.now().toString());
      imgEl.src = u.pathname + u.search;
    }
    toast(`Rotated ${slug}`, 'success');
  } catch (e) {
    toast(`Rotate failed: ${e.message}`, 'error');
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function handleReview(slug, action, card, buttons) {
  buttons.forEach(b => b.disabled = true);
  try {
    await api('/api/staged', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug, action }),
    });
    toast(`${action === 'approve' ? 'Approved' : 'Rejected'}: ${slug}`, 'success');
    state.staged = state.staged.filter(s => s.slug !== slug);
    card.remove();
    if (state.staged.length === 0) renderReview();
  } catch (e) {
    toast(`Error: ${e.message}`, 'error');
    buttons.forEach(b => b.disabled = false);
  }
}

// ---------- Eval grid ----------
function renderGrid() {
  const panel = document.getElementById('tab-grid');
  panel.replaceChildren();

  const brands = [...new Set(state.watches.map(w => w.brand))].sort();
  const filterRow = el('div', { class: 'grid-controls' });
  const search = el('input', { type: 'search', placeholder: 'Search brand / model / ref / slug…', value: state.gridFilter.search });
  search.oninput = (e) => { state.gridFilter.search = e.target.value.toLowerCase(); renderGrid(); search.focus(); search.setSelectionRange(search.value.length, search.value.length); };
  const statusSel = el('select', {});
  for (const s of ['all', 'Available', 'Reserved', 'Sold']) {
    const opt = el('option', { value: s }, s === 'all' ? 'All statuses' : s);
    if (state.gridFilter.status === s) opt.selected = true;
    statusSel.appendChild(opt);
  }
  statusSel.onchange = (e) => { state.gridFilter.status = e.target.value; renderGrid(); };
  const brandSel = el('select', {});
  for (const b of ['all', ...brands]) {
    const opt = el('option', { value: b }, b === 'all' ? 'All brands' : b);
    if (state.gridFilter.brand === b) opt.selected = true;
    brandSel.appendChild(opt);
  }
  brandSel.onchange = (e) => { state.gridFilter.brand = e.target.value; renderGrid(); };

  const flagCount = Object.keys(state.issues || {}).length;
  const flaggedToggle = el('button', {
    class: 'flagged-toggle' + (state.gridFilter.flagged ? ' on' : ''),
    title: 'Show only flagged watches',
  }, `🚩 Flagged (${flagCount})`);
  flaggedToggle.onclick = () => { state.gridFilter.flagged = !state.gridFilter.flagged; renderGrid(); };

  filterRow.append(search, statusSel, brandSel, flaggedToggle);
  panel.appendChild(filterRow);

  const filtered = state.watches.filter(w => {
    if (state.gridFilter.status !== 'all' && w.status !== state.gridFilter.status) return false;
    if (state.gridFilter.brand !== 'all' && w.brand !== state.gridFilter.brand) return false;
    if (state.gridFilter.flagged && !state.issues[w.slug]) return false;
    const q = state.gridFilter.search;
    if (q) {
      const hay = `${w.brand} ${w.model} ${w.reference} ${w.slug}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  filterRow.appendChild(el('span', { class: 'count' }, `${filtered.length} / ${state.watches.length}`));

  const grid = el('div', { class: 'eval-grid' });
  for (const w of filtered) grid.appendChild(evalCard(w));
  panel.appendChild(grid);
}

function evalCard(w) {
  const issue = state.issues[w.slug] || null;
  const card = el('div', { class: 'eval-card' + (issue ? ' is-flagged' : '') });
  const img = (w.images && w.images[0]) || null;
  card.appendChild(photoFrame(img, w.brand));

  const info = el('div', { class: 'info' });
  info.append(
    el('div', { class: 'brand-line' }, w.brand),
    el('div', { class: 'model-line' }, w.model),
    el('div', { class: 'specs' },
      el('span', {}, `Ref ${w.reference}`),
      el('span', {}, `${w.caseSizeMm}mm`),
      el('span', {}, w.movement),
    ),
    el('div', { class: 'boxpapers' },
      'Box: ', el('span', { class: w.hasBox ? 'yes' : 'no' }, w.hasBox ? 'YES' : 'NO'),
      ' · Papers: ', el('span', { class: w.hasPapers ? 'yes' : 'no' }, w.hasPapers ? 'YES' : 'NO'),
    ),
  );
  card.appendChild(info);

  // Issue editor — collapsed by default, expands on tap
  const issueBox = el('div', { class: 'issue-box' });
  const renderIssueBox = () => {
    issueBox.replaceChildren();
    const cur = state.issues[w.slug] || null;
    if (cur) {
      issueBox.appendChild(el('div', { class: 'issue-display' },
        el('span', { class: 'issue-flag' }, '🚩'),
        el('span', { class: 'issue-note' }, cur.note),
      ));
      const actions = el('div', { class: 'issue-actions' });
      actions.append(
        el('button', { class: 'edit-link', onclick: () => showEditor(cur.note) }, 'Edit note'),
        el('button', { class: 'edit-link', onclick: () => clearFlag(w.slug, renderIssueBox) }, 'Clear flag'),
      );
      issueBox.appendChild(actions);
    } else {
      const trigger = el('button', { class: 'flag-trigger' }, '🚩 Flag issue');
      trigger.onclick = () => showEditor('');
      issueBox.appendChild(trigger);
    }
  };
  const showEditor = (initial) => {
    issueBox.replaceChildren();
    const textarea = el('textarea', {
      class: 'issue-textarea',
      rows: 2,
      placeholder: 'Describe the issue (photo, data, anything)…',
    });
    textarea.value = initial;
    const save = el('button', { class: 'flag-save' }, 'Save flag');
    const cancel = el('button', { class: 'edit-link' }, 'Cancel');
    save.onclick = () => saveFlag(w.slug, textarea.value, renderIssueBox);
    cancel.onclick = renderIssueBox;
    issueBox.append(textarea, el('div', { class: 'issue-actions' }, save, cancel));
    textarea.focus();
  };
  renderIssueBox();
  card.appendChild(issueBox);

  const bottom = el('div', { class: 'row-bottom' });
  bottom.append(
    el('span', { class: 'price' }, fmtPrice(w.priceUsd)),
    el('span', { class: `status-chip ${w.status}` }, w.status),
    el('button', { class: 'edit-link', onclick: () => replacePhoto(w.slug) }, 'Replace photo'),
    el('button', { class: 'edit-link', onclick: () => openEdit(w.slug) }, 'Edit →'),
  );
  card.appendChild(bottom);
  return card;
}

async function saveFlag(slug, note, rerender) {
  const trimmed = (note || '').trim();
  if (!trimmed) {
    toast('Note required', 'error');
    return;
  }
  try {
    const res = await api(`/api/issues/${encodeURIComponent(slug)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: trimmed }),
    });
    state.issues[slug] = res.issue;
    toast(`Flagged: ${slug}`, 'success');
    rerender();
  } catch (e) {
    toast(`Flag failed: ${e.message}`, 'error');
  }
}

async function clearFlag(slug, rerender) {
  try {
    await api(`/api/issues/${encodeURIComponent(slug)}`, { method: 'DELETE' });
    delete state.issues[slug];
    toast(`Cleared flag: ${slug}`, 'success');
    rerender();
    // Recalc visible count in toolbar
    if (state.gridFilter.flagged) renderGrid();
  } catch (e) {
    toast(`Clear failed: ${e.message}`, 'error');
  }
}

// Click "Replace photo" on a card → prompt for file → upload → switch to Review tab
function replacePhoto(slug) {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.onchange = async () => {
    const file = picker.files && picker.files[0];
    if (!file) return;
    toast(`Processing ${file.name}…`, 'info');
    try {
      await uploadPhotoFor(slug, file, null);
      toast(`Staged photo for ${slug} — switch to Photo Review to approve.`, 'success');
      const staged = await api('/api/staged');
      state.staged = staged;
      setActiveTab('review');
    } catch (e) {
      toast(`Upload failed: ${e.message}`, 'error');
    }
  };
  picker.click();
}

function openEdit(slug) {
  state.editSlug = slug;
  setActiveTab('edit');
}

// ---------- Edit tab ----------
function renderEdit() {
  const panel = document.getElementById('tab-edit');
  panel.replaceChildren();

  const hint = el('p', { class: 'panel-hint' },
    'Pick a watch and edit one field at a time. Saves immediately to ',
    el('code', {}, 'catalogo mayo/CATALOGO RELOJES…'),
    ' (or ', el('code', {}, '_status-overrides.json'),
    ' for status) and re-runs the importer.',
  );
  panel.appendChild(hint);

  const form = el('div', { class: 'edit-form' });
  const slugField = el('div', { class: 'field' });
  slugField.append(el('label', { for: 'edit-slug' }, 'Watch'));
  const select = el('select', { id: 'edit-slug' });
  select.appendChild(el('option', { value: '' }, '— pick a watch —'));
  for (const w of state.watches) {
    const opt = el('option', { value: w.slug }, `${w.brand} ${w.model} (${w.reference})`);
    if (state.editSlug === w.slug) opt.selected = true;
    select.appendChild(opt);
  }
  select.onchange = (e) => { state.editSlug = e.target.value || null; renderEdit(); };
  slugField.appendChild(select);
  form.appendChild(slugField);

  const watch = state.watches.find(w => w.slug === state.editSlug);
  if (!watch) {
    panel.appendChild(form);
    return;
  }

  // Preview
  form.appendChild(el('div', { class: 'preview' },
    photoFrame((watch.images && watch.images[0]) || null, watch.brand),
    el('div', { class: 'kv' },
      el('div', { class: 'k' }, 'Slug'), el('div', { class: 'v', style: 'font-family: ui-monospace, monospace; color: var(--gold);' }, watch.slug),
      el('div', { class: 'k' }, 'Ref'), el('div', { class: 'v' }, watch.reference),
      el('div', { class: 'k' }, 'Mvmt'), el('div', { class: 'v' }, watch.movement),
      el('div', { class: 'k' }, 'Size'), el('div', { class: 'v' }, `${watch.caseSizeMm}mm`),
    ),
  ));

  // Editable fields
  form.appendChild(editField('Price (USD)', 'price', 'number', String(watch.priceUsd), `current: ${fmtPrice(watch.priceUsd)}`));
  form.appendChild(editField('Has Box', 'hasBox', 'select', watch.hasBox ? 'SI' : 'NO', `current: ${watch.hasBox ? 'YES' : 'NO'}`, [['SI', 'YES'], ['NO', 'NO']]));
  form.appendChild(editField('Has Papers', 'hasPapers', 'select', watch.hasPapers ? 'SI' : 'NO', `current: ${watch.hasPapers ? 'YES' : 'NO'}`, [['SI', 'YES'], ['NO', 'NO']]));
  form.appendChild(editField('Status', 'status', 'select', watch.status, `current: ${watch.status}`,
    [['Available', 'Available'], ['Reserved', 'Reserved'], ['Sold', 'Sold']]));

  panel.appendChild(form);
}

function editField(label, field, kind, initial, helper, options) {
  const wrap = el('div', { class: 'field' });
  wrap.append(el('label', {}, label));
  let input;
  if (kind === 'select') {
    input = el('select', {});
    for (const [val, lbl] of options) {
      const opt = el('option', { value: val }, lbl);
      if (val === initial) opt.selected = true;
      input.appendChild(opt);
    }
  } else {
    input = el('input', { type: kind, value: initial });
  }
  const save = el('button', { class: 'btn btn-primary' }, 'Save');
  save.style.padding = '8px 16px';
  save.onclick = async () => {
    save.disabled = true;
    try {
      const value = String(input.value).trim();
      if (!value) throw new Error('value required');
      await api(`/api/watches/${encodeURIComponent(state.editSlug)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ field, value }),
      });
      toast(`Saved: ${label}`, 'success');
      await loadAll();
    } catch (e) {
      toast(`Error: ${e.message}`, 'error');
      save.disabled = false;
    }
  };
  const right = el('div', {}, input, el('div', { class: 'current' }, helper));
  wrap.append(right, save);
  return wrap;
}

// ---------- Boot ----------
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setActiveTab(b.dataset.tab)));
document.getElementById('refresh').addEventListener('click', () => { toast('Refreshing…'); loadAll(); });
setActiveTab('batches');
loadAll();
