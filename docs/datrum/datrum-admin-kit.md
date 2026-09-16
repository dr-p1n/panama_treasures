# DATRUM Client Admin — white-label project file

A client-facing admin panel that lets a non-technical owner edit their own
inventory, with no database, no CMS licence and no hosting bill beyond what the
site already costs. Built and running for Panama Treasures; this file is the
reusable version.

Two ways to use it:

- **Pitch** — open `admin-demo.html`, change the `CONFIG` block at the top to the
  prospect's branding and inventory, and you have a clickable demo in ~15 minutes.
  No build step, no backend, no network. See [§6](#6-the-demo-file).
- **Build** — [§3](#3-the-70-that-does-not-change) is the architecture and
  [§4](#4-the-30-you-change-per-prospect) is the swap list. Reference
  implementation: `github.com/dr-p1n/panama_treasures`, paths given throughout.

---

## 1. The pitch in four sentences

Their website content lives in their Git repo. The admin panel writes to that
repo through the GitHub API, onto a staging branch, so nothing they touch is
live until they press **Promote**. Promoting merges the branch, which triggers
the deploy they already have. Every edit is an ordinary commit, so the audit
log, the diff and the undo are all just Git — nothing to build, nothing to back
up, nothing to keep running.

**What that is worth saying out loud to a prospect:** no monthly CMS fee, no
database to be breached, no "the CMS is down", no vendor lock-in — if they ever
leave, they keep a plain repo of their own content. The cost to run it is zero
above their existing static hosting.

**What it is not:** not a page builder, not e-commerce, not multi-tenant SaaS.
It edits structured records, well, for a handful of trusted users.

---

## 2. When this shape fits — and when it does not

| Fits | Does not fit |
|---|---|
| Content lives in the repo (CSV/JSON/MD/TS) and the site is statically built | Content already lives in a database the site reads at runtime |
| 2–10 editors, all trusted | Public sign-up, or dozens of editors |
| Edits are occasional — daily, not per-minute | High-frequency writes, or anything needing instant publish |
| A rebuild-and-deploy delay of a few minutes is acceptable | Live inventory that must reflect a sale within seconds |
| Records with a fixed shape: price, status, flags, photos | Freeform page layout and rich text |

If two or more land in the right-hand column, sell something else. The Git-as-
database trick buys its simplicity by accepting a deploy-shaped write latency;
pushing past that is where it stops being elegant.

---

## 3. The 70% that does not change

Five load-bearing decisions. Keep all five or the economics stop working.

### 3.1 Auth is the edge platform's, not yours

Cloudflare Access sits in front of `/admin*` and handles login, identity and
session. The app only ever **verifies** the JWT Access injects — it never
redirects to a login page, because redirecting loops forever on any hostname
Access does not actually cover.

- Reference: `src/lib/access-auth.ts`, `src/middleware.ts`
- Free up to 50 users. No password storage, no session table, no reset flow.
- **Fail closed in production, open in local dev.** Unconfigured = 403, never
  "allow".
- Emit *distinct* messages for the three failure modes — not configured / no
  assertion / invalid assertion. You will be debugging this without dashboard
  access at some point, and the message is the only signal you get.
- **Access can only gate a hostname whose DNS zone is on the same Cloudflare
  account as the Access application.** Confirm which account owns the zone
  *before* promising a URL. Getting this wrong produces an app that creates
  cleanly and gates nothing.

> **Portability caveat.** For a client whose DNS you do not control, Access may
> not be available. Fallback: a shared-secret gate behind the same
> `requireAdmin()` seam — swap the implementation, leave every endpoint alone.
> Decide per client; do not build both speculatively.

### 3.2 Git is the database

Edits are commits. There is no other store.

- Read/write via the **GitHub Contents API** (`GET`/`PUT /repos/{o}/{r}/contents/{path}`).
- All writes land on a long-lived staging branch, created on demand from the
  base branch the first time anyone edits.
- **Promote** = `POST /repos/{o}/{r}/merges` (staging → main), which triggers the
  existing deploy workflow. No new deploy logic.
- No admin endpoint writes to the live branch except that one merge.
- Reference: `src/lib/github-catalog.ts`
- Token: a **fine-grained PAT, `Contents: Read and write`, that one repo only.**
  Never a classic token, never org-wide.

### 3.3 Writes are SHA-pinned, so concurrent edits conflict instead of vanishing

Every `PUT` carries the file SHA that was read. If someone else committed
first, GitHub rejects it and the user is told to reload — rather than silently
overwriting a colleague. Surface it as a 409; do not retry it automatically.

This is about ten lines of code and it is the difference between "two people can
use this" and "two people will eventually lose each other's work".

### 3.4 Config is read at runtime, not build time

On Cloudflare Pages, dashboard variables exist **only as runtime bindings**. If
the site builds in CI and ships via `wrangler pages deploy`, a `process.env`
read returns `undefined` in production — silently, with no error.

- Read via `getRequestContext().env`, falling back to `process.env` for local dev.
- Reference: `src/lib/runtime-env.ts`
- Variables bind **per deployment**: setting one changes nothing until a redeploy.

This one costs a day of confused debugging on every project where it is
forgotten. It has already cost it on two.

### 3.5 If the site renders from generated data, regenerate in CI

Many of these sites don't read the source file directly — they read something
built from it (a generator turning CSV into typed data, resizing images, etc.).
That generator is usually Python or something else the edge runtime cannot run.

**Do not port the generator to the edge.** Add a workflow that runs it on the
staging branch and commits the regenerated output back:

- Reference: `.github/workflows/regenerate-catalog.yml`
- Trigger on pushes to the staging branch, filtered to the *source* paths.
- The regenerated files must **not** be in that path filter, or the bot's own
  commit retriggers the workflow forever.
- `concurrency` group so two quick edits regenerate in order rather than racing.

The admin endpoint then only has to patch one cell or one key. It never needs to
understand the whole data model.

> **The failure this creates, and the guard for it.** The generator, the local
> tooling and the admin must all point at the *same* source file. On Panama
> Treasures they silently drifted to different ones; rerunning the generator
> regenerated 42 records instead of 77, deleting every record whose photo the
> stale source could no longer name. Declare the source path **once**, in a
> file every consumer reads (`scripts/_catalog-source.json`), and make
> "regenerate, expect an empty diff" a step you actually run.

### 3.6 The UI contract

The shape users understand, in this order:

1. **A pending banner, always visible** — *"N pending changes on staging"* plus a
   **Promote to live** button, disabled when N = 0, with the pending commit
   messages listed under it. This is what makes "nothing is live yet" legible.
2. **Inline per-field autosave** — one field, one save, one commit. No form, no
   modal, no bulk Save button. Text commits on Enter *and* blur, deduplicated so
   one edit is never posted twice.
3. **Live vs pending are visually distinct** — the row shows the *live* value
   with a `live:` badge; an edited field is marked `pending`. The row does not
   silently adopt the new value, because the site has not adopted it either.
4. **Errors render next to the field, in full** — including the rejected value,
   still on screen. A validation message that explains the *consequence*
   ("this piece would disappear from the site") beats one that states a rule.
5. **A filter box** — anything past ~30 rows needs one.
6. **It works on a phone.** The owner will use it on a phone. Stack the columns
   below ~820px; check for horizontal overflow rather than assuming.

Reference: `src/app/admin/AdminCatalog.tsx`

### 3.7 Validate against what the pipeline will do, not just against types

The generator silently dropped records priced outside a band, so the admin
rejects prices outside that band and says why. **Find the equivalent rule in
each client's pipeline and enforce it at the edit endpoint.** Anywhere the
generator *filters or drops* input is a place a well-meaning edit can delete
live content.

---

## 4. The 30% you change per prospect

Work top to bottom; this is roughly the build order too.

| # | What | Where (reference repo) | Notes |
|---|---|---|---|
| 1 | Client name, colours, logo | `CONFIG.theme` in the demo; `const C` in `AdminCatalog.tsx` | Take colours from their live site |
| 2 | Entity nouns | `CONFIG.entity` | watch / boat / vehicle / unit / dish |
| 3 | Editable fields + types | `CONFIG.fields`; `CSV_COLUMN` + the field union in the edit route | The real per-client work |
| 4 | Validation rules | `parsePriceInput`, `formatSiNo` | Derived from §3.7, not invented |
| 5 | Source file shape | `src/lib/csv.ts` or a JSON equivalent | CSV, JSON, front-matter, TS |
| 6 | Where each field lives | `editCsvCell` vs `editStatus` | Often two files: the export, plus an overrides file for things the export cannot express |
| 7 | Repo, branches | `GITHUB_REPO`, `CATALOG_STAGING_BRANCH`, `CATALOG_BASE_BRANCH` | Env vars — no code change |
| 8 | Who gets in | Access policy emails | Also the commercial gate: their address goes on when they pay |
| 9 | Is there a generator? | `.github/workflows/regenerate-catalog.yml` | Delete the workflow if the site reads the source directly |

**Rule of thumb:** if a change means editing anything in §3, stop and ask whether
this client actually fits (§2). The template earns its keep by making rows 1–9
cheap; it stops being a template the moment §3 is negotiable.

### Field types worth having in the kit

| Type | Control | Writes | Watch out for |
|---|---|---|---|
| Money | text input, commit on Enter/blur | one cell | Preserve the file's existing number format rather than imposing one — sources differ (`" $1,700.00 "` vs `$1700`) |
| Enum / status | `<select>` | often an overrides file, not the export | The default value should be represented by *absence* of a key |
| Boolean | checkbox | one cell | Map to whatever the source uses — `SI`/`NO`, `Y`/`N`, `true` |
| Short text | text input | one cell | Quote/escape correctly for the format |
| Photo | upload + preview | a binary commit | Background removal via Workers AI, then commit the PNG. Heaviest field type; quote it separately |

---

## 5. Build order

Ship 1 and 2; they are most of the value. 3 and 4 are upsells.

1. **Read-only, gated.** `/admin` lists the records behind Access. Proves the
   auth story, which is the part that surprises people. Half a day.
2. **Editing + promote.** Staging branch, per-field save, pending banner,
   promote, regenerate workflow. This is the sellable product.
3. **Photos.** Upload, background removal, commit. Genuinely valuable to a
   dealer, and the most effort — scope separately.
4. **Audit log + undo.** Read `GET /repos/.../commits` and render it; undo is
   restoring a file from the parent commit through the same SHA-pinned write.
   **Do not build a log store** — Git already has author, timestamp and diff.

---

## 6. The demo file

`admin-demo.html` — one file, no build, no backend, no network. Open it in a
browser and it works, including from a USB stick in a meeting room.

Everything you change lives in the `CONFIG` object at the top:

```js
const CONFIG = {
  client: 'Panama Treasures',       // prospect name
  panelName: 'Admin',
  blurb: '…',                        // one line under the title
  theme: { bg, panel, accent, … },   // their colours
  entity: { singular, plural },      // what they sell
  fields: [ … ],                     // money / enum / boolean / text
  rows: [ … ],                       // 8–12 of their real products
  demo: { latencyMs, showConflictToggle, ribbon },
};
```

**Prep for a pitch, in order:**

1. Replace `rows` with 8–12 of the prospect's actual products, with real prices.
   Nothing lands like a demo full of their own stock.
2. Set `theme` from their site's colours, and `client` to their name.
3. Adjust `fields` to what they actually track. Drop what they don't; the layout
   adapts.
4. Point `image` at real product photo URLs if you have them.

**Demoing it — the three moments that sell it:**

1. Change a price → the banner counts up and the commit message appears. *"Nothing
   is live yet. Your site hasn't changed."*
2. Press **Promote to live**. *"Now it's live, and that's a commit in your repo —
   your history, your undo, forever."*
3. Tick **Simulate a concurrent edit**, then save. The 409 appears. *"If your
   colleague edits the same thing first, you get told. You never silently
   overwrite each other."*

Point 3 is the one that separates this from a spreadsheet, and it takes ten
seconds. Use it.

The demo intentionally carries a *"Demo — no data is saved"* ribbon. Leave it on:
it is a good-faith signal in a sales meeting and it stops a screenshot from
being mistaken for their live system. Change the wording in `CONFIG.demo.ribbon`
if you want, but keep something there.

**What the demo deliberately fakes:** login (there is none), the network, the
repo, and the deploy. Everything else — validation, conflicts, pending state,
promote — behaves as the real system does. If you are asked "is this real?",
the honest answer is that it is the real interface over a simulated backend,
and the built version is live for another client.

---

## 7. What to quote

Reusable across clients; the per-client cost is §4, not §3.

| Phase | Scope | Rough effort |
|---|---|---|
| 1 | Gated read-only admin | 0.5 day |
| 2 | Editing + staging + promote + regenerate workflow | 2–3 days |
| 3 | Photo upload + background removal | 2–3 days |
| 4 | Audit log + undo | 1 day |

Running cost is effectively zero: Access is free to 50 users, the repo is free,
CI minutes are negligible, and hosting is whatever the site already costs. Say
so — it is a genuine differentiator against a CMS subscription, and it is the
reason the maintenance conversation is easy later.

**Setup the client must do themselves** (you cannot, and should not, do these
with their credentials): create the Access application and policy on their
Cloudflare account, create the fine-grained GitHub token, and set the runtime
variables. Hand them exact steps —
`docs/hosted-admin-setup.md` in the reference repo is a worked example of the
level of detail that avoids a week of back-and-forth.

---

## 8. Pre-flight checklist

Before promising this to a prospect:

- [ ] Their content is in a repo, or can be, without a rewrite (§2)
- [ ] You know which Cloudflare account owns the DNS zone (§3.1)
- [ ] You know whether a generator step exists, and what it silently drops (§3.5, §3.7)
- [ ] The source-of-truth file is declared in exactly one place (§3.5)
- [ ] Their editor count is under ~10 and all are trusted
- [ ] They accept a few minutes between Promote and the change appearing

Before handing it over:

- [ ] Round-trip test: parse and re-serialise their real source file, byte-identical
- [ ] Regenerate with no edits → empty diff
- [ ] A stale-SHA write returns 409 and leaves the file untouched
- [ ] An out-of-range value is rejected with a message naming the consequence
- [ ] Works at 375px with no horizontal scroll
- [ ] Every admin endpoint calls the auth gate — not just the middleware matcher

---

# Appendix — `admin-demo.html` (complete source)

The standalone demo referenced in §6, inlined so this single file carries the
whole kit. To use it: copy everything between the fences into a file named
`admin-demo.html` and open it in a browser. No build step, no server, no
network — it runs from the filesystem.

Re-skinning for a prospect means editing only the `CONFIG` object near the top;
everything below the `ENGINE` divider is generic.

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>DATRUM — Client Admin Demo</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  .wrap { padding: 24px; min-height: 100vh; }
  h1 { font-size: 1.5rem; margin: 0 0 4px; }
  .sub { font-size: 0.85rem; margin: 0 0 16px; }
  .demo-ribbon {
    display: inline-block; font-size: 0.65rem; letter-spacing: 0.08em; text-transform: uppercase;
    padding: 3px 8px; border-radius: 3px; margin-bottom: 12px; font-weight: 700;
  }
  .banner { border-radius: 4px; padding: 12px 14px; border: 1px solid; }
  .banner-top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .banner strong { font-size: 0.9rem; }
  button.promote {
    padding: 7px 16px; border-radius: 4px; font-weight: 600; font-size: 0.8rem;
    cursor: pointer; border: 1px solid;
  }
  button.promote[disabled] { cursor: default; }
  .commits { margin: 10px 0 0; padding-left: 18px; font-size: 0.75rem; }
  .commits li { margin-bottom: 2px; }
  .promote-msg { margin: 10px 0 0; font-size: 0.8rem; }
  .toolbar { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin: 20px 0 14px; }
  input[type="search"] {
    flex: 1 1 260px; max-width: 420px; padding: 9px 12px; border-radius: 4px; font-size: 0.85rem;
    border: 1px solid;
  }
  .demo-toggle { display: flex; align-items: center; gap: 6px; font-size: 0.75rem; cursor: pointer; }
  .rows { display: grid; gap: 10px; }

  /* The one place this layout needs a breakpoint: on a phone the editing
     columns must stack instead of running off the right edge. */
  .row {
    display: grid; grid-template-columns: minmax(200px, 2fr) 150px 140px 150px;
    gap: 14px; align-items: center; border-radius: 4px; padding: 10px 12px; border: 1px solid;
  }
  @media (max-width: 820px) {
    .row { grid-template-columns: 1fr; align-items: stretch; gap: 10px; }
  }
  .ident { display: flex; gap: 12px; align-items: center; min-width: 0; }
  .thumb { width: 56px; height: 56px; flex: 0 0 56px; border-radius: 3px; object-fit: cover; }
  .title { font-weight: 600; font-size: 0.88rem; }
  .subtitle { font-size: 0.75rem; }
  .badge { display: inline-block; margin-top: 4px; font-size: 0.65rem; padding: 1px 6px; border-radius: 3px; }
  .cell-label { font-size: 0.65rem; margin-bottom: 3px; display: flex; gap: 6px; align-items: center; }
  .state { font-size: 0.65rem; }
  .cell-error { font-size: 0.68rem; margin-top: 3px; }
  .control { width: 100%; padding: 6px 8px; border-radius: 3px; font-size: 0.8rem; border: 1px solid; }
  .toggles { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .toggle { display: flex; align-items: center; gap: 6px; font-size: 0.75rem; cursor: pointer; }
  .empty { font-size: 0.85rem; }
</style>
</head>
<body>
<div class="wrap" id="app"></div>

<script>
/* ==========================================================================
   DATRUM white-label admin — standalone demo
   --------------------------------------------------------------------------
   No backend, no build, no network. Open the file and click. Every save is
   simulated in memory and disappears on reload.

   PROTOTYPING FOR A PROSPECT: everything you need to change is in CONFIG
   below. Nothing under "ENGINE" should need editing to re-skin this for a
   different client or a different kind of inventory.
   ========================================================================== */

const CONFIG = {
  /* ---- 1. Identity ---------------------------------------------------- */
  client: 'Panama Treasures',
  panelName: 'Admin',
  // One-line explainer under the title. Say where edits go.
  blurb: 'Edits are saved to the staging branch immediately and go live when you promote.',

  /* ---- 2. Theme -------------------------------------------------------- */
  // Pull these from the prospect's own site so the demo looks like theirs.
  theme: {
    bg: '#0f0e0c',
    panel: '#1a1917',
    panelAlt: '#252422',
    border: 'rgba(201,169,110,0.15)',
    accent: '#c9a96e',
    accentText: '#1a1917',
    text: '#f8f6f1',
    muted: '#999999',
    error: '#ff8a80',
    pending: '#ffd166',
  },

  /* ---- 3. What is being managed --------------------------------------- */
  entity: { singular: 'watch', plural: 'watches' },

  /* ---- 4. Editable fields ---------------------------------------------
     Field types the engine renders: 'money', 'enum', 'boolean', 'text'.
     Add or remove freely — the row layout adapts.                          */
  fields: [
    {
      key: 'price',
      label: 'Price (USD)',
      type: 'money',
      // Guard rails matter: the real system drops rows priced outside its
      // import band, so an out-of-range save would delete a listing.
      min: 50,
      max: 50000,
      rangeMessage:
        'Price must be between $50 and $50,000. The catalog importer drops rows outside that range, so this piece would disappear from the site instead of being repriced.',
    },
    {
      key: 'status',
      label: 'Status',
      type: 'enum',
      options: ['Available', 'Reserved', 'Sold'],
      // Drives the "live:" badge colour.
      badges: {
        Available: { fg: '#1a7f37', bg: '#e6f4ea' },
        Reserved: { fg: '#9a6700', bg: '#fff4d6' },
        Sold: { fg: '#6e6e6e', bg: '#eeeeee' },
      },
    },
    { key: 'hasBox', label: 'Box', type: 'boolean', group: 'extras' },
    { key: 'hasPapers', label: 'Papers', type: 'boolean', group: 'extras' },
  ],

  /* ---- 5. Demo data ----------------------------------------------------
     8-12 rows is plenty for a pitch. `image` can be any URL or a data: URI;
     leave it empty for a neutral placeholder block.                        */
  rows: [
    { id: 'r1', title: 'Baume & Mercier', subtitle: 'Capeland · MOA10082', values: { price: 1700, status: 'Available', hasBox: false, hasPapers: false } },
    { id: 'r2', title: 'Bvlgari',         subtitle: 'Aluminium · DGP40C6GLDCH', values: { price: 16500, status: 'Available', hasBox: false, hasPapers: false } },
    { id: 'r3', title: 'Cartier',         subtitle: 'Ballon Bleu · 3001', values: { price: 5500, status: 'Reserved', hasBox: true, hasPapers: false } },
    { id: 'r4', title: 'Cartier',         subtitle: 'Santos · 2935', values: { price: 4100, status: 'Sold', hasBox: true, hasPapers: true } },
    { id: 'r5', title: 'Omega',           subtitle: 'Seamaster Aqua Terra · 231.10', values: { price: 3500, status: 'Available', hasBox: true, hasPapers: true } },
    { id: 'r6', title: 'Rolex',           subtitle: 'Explorer II · 216570', values: { price: 21500, status: 'Available', hasBox: true, hasPapers: true } },
    { id: 'r7', title: 'Rolex',           subtitle: 'Datejust · 116234', values: { price: 9000, status: 'Available', hasBox: false, hasPapers: false } },
    { id: 'r8', title: 'TAG Heuer',       subtitle: 'Carrera Calibre 8 · WAR5013', values: { price: 2100, status: 'Available', hasBox: false, hasPapers: false } },
  ],

  /* ---- 6. Demo behaviour ---------------------------------------------- */
  demo: {
    latencyMs: 550,          // makes saves feel like real network calls
    showConflictToggle: true, // lets you demo the concurrent-edit guard live
    ribbon: 'Demo — no data is saved',
  },
};

/* ==========================================================================
   ENGINE — generic below this line. Re-skinning should not require edits.
   ========================================================================== */

const T = CONFIG.theme;
const app = document.getElementById('app');

// In-memory stand-in for the staging branch: a list of commits, exactly what
// the real Promote button merges.
const staging = { commits: [], forceConflict: false };
// key `${rowId}:${fieldKey}` -> { value, state: 'saving'|'pending'|'error', message }
const fieldState = new Map();
let query = '';
let promoteMessage = '';
let promoting = false;

const field = (key) => CONFIG.fields.find((f) => f.key === key);
const money = (n) => '$' + Number(n).toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function displayValue(f, raw) {
  if (f.type === 'money') return money(raw);
  if (f.type === 'boolean') return raw ? 'yes' : 'no';
  return String(raw);
}

/* --- the simulated API ---------------------------------------------------
   Mirrors the real endpoint's contract: validate, reject stale writes with a
   409, otherwise record a commit and report the change as pending.        */
function save(rowId, fieldKey, value) {
  const row = CONFIG.rows.find((r) => r.id === rowId);
  const f = field(fieldKey);

  return new Promise((resolve) => {
    setTimeout(() => {
      if (f.type === 'money') {
        const amount = Number(String(value).replace(/[$,\s]/g, ''));
        if (!String(value).trim() || !Number.isFinite(amount)) {
          return resolve({ ok: false, status: 400, message: `Price must be numeric, got "${value}".` });
        }
        if (amount < f.min || amount > f.max) {
          return resolve({ ok: false, status: 400, message: f.rangeMessage });
        }
        value = amount;
      }

      if (staging.forceConflict) {
        staging.forceConflict = false;
        const box = document.getElementById('conflict-toggle');
        if (box) box.checked = false;
        return resolve({
          ok: false,
          status: 409,
          message: 'This file changed on the staging branch since you loaded it. Reload the admin and redo the edit.',
        });
      }

      const before = row.values[fieldKey];
      if (before === value) {
        return resolve({ ok: true, changed: false, value, message: 'Already set to that value.' });
      }

      // The real system does not mutate the live row here either — it commits
      // to staging and the row only catches up after a promote + deploy.
      staging.commits.push({
        id: Math.random().toString(16).slice(2, 9),
        message: `admin: ${row.title} ${row.subtitle.split('·').pop().trim()} ${fieldKey} ${displayValue(f, before)} -> ${displayValue(f, value)}`,
      });
      row.pending = row.pending || {};
      row.pending[fieldKey] = value;
      resolve({ ok: true, changed: true, value });
    }, CONFIG.demo.latencyMs);
  });
}

function promote() {
  return new Promise((resolve) => {
    setTimeout(() => {
      if (staging.commits.length === 0) {
        return resolve({ merged: false, message: 'Nothing to promote — staging matches live.' });
      }
      // A promote is where staged edits become the live values.
      for (const row of CONFIG.rows) {
        if (row.pending) {
          Object.assign(row.values, row.pending);
          delete row.pending;
        }
      }
      fieldState.clear();
      staging.commits = [];
      resolve({
        merged: true,
        message: 'Promoted. The site rebuilds automatically and is usually live within a few minutes.',
      });
    }, CONFIG.demo.latencyMs);
  });
}

/* --- rendering ---------------------------------------------------------- */

function stateChip(st) {
  if (!st) return '';
  if (st.state === 'saving') return `<span class="state" style="color:${T.muted}">saving…</span>`;
  if (st.state === 'error') return `<span class="state" style="color:${T.error}">failed</span>`;
  if (st.state === 'pending') return `<span class="state" style="color:${T.pending}">${esc(st.message || 'pending')}</span>`;
  return '';
}

// What the control shows: a rejected or in-flight value stays visible so the
// error sits next to what caused it; otherwise the staged value, else the live one.
function shownValue(row, f, st) {
  if (st && (st.state === 'error' || st.state === 'saving')) {
    return f.type === 'boolean' ? st.value === true || st.value === 'true' : st.value;
  }
  if (row.pending && f.key in row.pending) return row.pending[f.key];
  return row.values[f.key];
}

function cell(row, f) {
  const st = fieldState.get(`${row.id}:${f.key}`);
  const live = row.values[f.key];
  const shown = shownValue(row, f, st);
  const ctrlStyle = `background:${T.panelAlt};border-color:${T.border};color:${T.text}`;

  let control = '';
  if (f.type === 'enum') {
    const opts = f.options
      .map((o) => `<option value="${esc(o)}"${o === shown ? ' selected' : ''}>${esc(o)}</option>`)
      .join('');
    control = `<select class="control" style="${ctrlStyle}" data-row="${row.id}" data-field="${f.key}" data-kind="enum">${opts}</select>`;
  } else if (f.type === 'money') {
    control = `<input class="control" style="${ctrlStyle}" type="text" inputmode="decimal"
      value="${esc(shown)}" data-row="${row.id}" data-field="${f.key}" data-kind="money">`;
  } else {
    control = `<input class="control" style="${ctrlStyle}" type="text"
      value="${esc(shown)}" data-row="${row.id}" data-field="${f.key}" data-kind="text">`;
  }

  const error = st && st.state === 'error'
    ? `<div class="cell-error" style="color:${T.error}">${esc(st.message)}</div>` : '';

  return `<div>
    <div class="cell-label" style="color:${T.muted}">${esc(f.label)} ${stateChip(st)}</div>
    ${control}${error}
  </div>`;
}

function toggles(row) {
  const items = CONFIG.fields.filter((f) => f.type === 'boolean').map((f) => {
    const st = fieldState.get(`${row.id}:${f.key}`);
    const shown = shownValue(row, f, st);
    return `<label class="toggle" style="color:${T.muted}">
      <input type="checkbox"${shown ? ' checked' : ''} data-row="${row.id}" data-field="${f.key}" data-kind="boolean">
      ${esc(f.label)} ${stateChip(st)}
    </label>`;
  }).join('');
  return `<div class="toggles">${items}</div>`;
}

function rowHtml(row) {
  const statusField = CONFIG.fields.find((f) => f.type === 'enum' && f.badges);
  let badge = '';
  if (statusField) {
    const liveVal = row.values[statusField.key];
    const c = statusField.badges[liveVal] || { fg: T.muted, bg: 'transparent' };
    badge = `<span class="badge" style="color:${c.fg};background:${c.bg}">live: ${esc(liveVal)}</span>`;
  }
  const thumb = row.image
    ? `<img class="thumb" src="${esc(row.image)}" alt="">`
    : `<div class="thumb" style="background:${T.panelAlt}"></div>`;

  const cells = CONFIG.fields
    .filter((f) => f.type !== 'boolean')
    .map((f) => cell(row, f))
    .join('');

  return `<div class="row" style="background:${T.panel};border-color:${T.border}">
    <div class="ident">
      ${thumb}
      <div style="min-width:0">
        <div class="title">${esc(row.title)}</div>
        <div class="subtitle" style="color:${T.muted}">${esc(row.subtitle)}</div>
        ${badge}
      </div>
    </div>
    ${cells}
    ${toggles(row)}
  </div>`;
}

function render() {
  document.body.style.background = T.bg;
  document.body.style.color = T.text;

  const pending = staging.commits.length;
  const q = query.trim().toLowerCase();
  const rows = CONFIG.rows.filter((r) =>
    !q || `${r.title} ${r.subtitle} ${Object.values(r.values).join(' ')}`.toLowerCase().includes(q)
  );

  const commitList = staging.commits.length
    ? `<ul class="commits" style="color:${T.muted}">${staging.commits.slice(-8).map((c) => `<li>${esc(c.message)}</li>`).join('')}</ul>`
    : '';

  const conflictToggle = CONFIG.demo.showConflictToggle
    ? `<label class="demo-toggle" style="color:${T.muted}" title="Simulates a second admin having edited the same file first">
         <input type="checkbox" id="conflict-toggle"${staging.forceConflict ? ' checked' : ''}>
         Simulate a concurrent edit on the next save
       </label>`
    : '';

  app.innerHTML = `
    <div class="demo-ribbon" style="background:${T.pending};color:${T.accentText}">${esc(CONFIG.demo.ribbon)}</div>
    <h1>${esc(CONFIG.client)} — ${esc(CONFIG.panelName)}</h1>
    <p class="sub" style="color:${T.muted}">${CONFIG.rows.length} ${esc(CONFIG.entity.plural)}. ${esc(CONFIG.blurb)}</p>

    <div class="banner" style="background:${T.panel};border-color:${pending ? T.pending : T.border}">
      <div class="banner-top">
        <strong style="color:${pending ? T.pending : T.muted}">
          ${pending ? `${pending} pending change${pending === 1 ? '' : 's'} on staging` : 'No pending changes — staging matches the live site'}
        </strong>
        <button class="promote" id="promote"${pending && !promoting ? '' : ' disabled'}
          style="border-color:${pending ? T.accent : T.border};background:${pending ? T.accent : 'transparent'};color:${pending ? T.accentText : T.muted}">
          ${promoting ? 'Promoting…' : 'Promote to live'}
        </button>
      </div>
      ${promoteMessage ? `<p class="promote-msg">${esc(promoteMessage)}</p>` : ''}
      ${commitList}
    </div>

    <div class="toolbar">
      <input type="search" id="filter" value="${esc(query)}"
        placeholder="Filter ${esc(CONFIG.entity.plural)}…"
        style="background:${T.panel};border-color:${T.border};color:${T.text}">
      ${conflictToggle}
    </div>

    <div class="rows">
      ${rows.map(rowHtml).join('') || `<p class="empty" style="color:${T.muted}">No ${esc(CONFIG.entity.plural)} match “${esc(query)}”.</p>`}
    </div>
  `;
  wire();
}

function wire() {
  const filter = document.getElementById('filter');
  if (filter) {
    filter.addEventListener('input', (e) => {
      query = e.target.value;
      const at = e.target.selectionStart;
      render();
      const next = document.getElementById('filter');
      next.focus();
      next.setSelectionRange(at, at);
    });
  }

  const conflict = document.getElementById('conflict-toggle');
  if (conflict) conflict.addEventListener('change', (e) => { staging.forceConflict = e.target.checked; });

  const promoteBtn = document.getElementById('promote');
  if (promoteBtn) {
    promoteBtn.addEventListener('click', async () => {
      promoting = true; promoteMessage = ''; render();
      const result = await promote();
      promoting = false; promoteMessage = result.message; render();
    });
  }

  for (const el of app.querySelectorAll('[data-kind]')) {
    const { row, field: key, kind } = el.dataset;

    if (kind === 'enum') {
      el.addEventListener('change', (e) => commit(row, key, e.target.value));
    } else if (kind === 'boolean') {
      el.addEventListener('change', (e) => commit(row, key, e.target.checked));
    } else {
      // Text and money commit on Enter or on blur, never twice for one edit.
      let sent = el.value;
      const go = () => { if (el.value.trim() && el.value !== sent) { sent = el.value; commit(row, key, el.value.trim()); } };
      el.addEventListener('blur', go);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); el.blur(); } });
    }
  }
}

async function commit(rowId, fieldKey, value) {
  const key = `${rowId}:${fieldKey}`;
  fieldState.set(key, { value, state: 'saving' });
  render();

  const result = await save(rowId, fieldKey, value);
  if (!result.ok) {
    fieldState.set(key, { value, state: 'error', message: result.message });
  } else {
    fieldState.set(key, { value: result.value, state: 'pending', message: result.changed ? undefined : result.message });
  }
  render();
}

render();
</script>
</body>
</html>
```
