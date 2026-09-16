# Hosted admin — Phases 2, 3, 4 (build instructions)

Self-contained build spec for whoever/whatever implements this next (written to hand off without back-and-forth). Repo: `github.com/dr-p1n/panama_treasures`. Default branch: `main`.

> **Status: Phase 2 is built.** See "Phase 2 — as built" below for what shipped and the two corrections this spec needed. Phases 3 and 4 are still open; read the corrections before starting Phase 3, because one of them (which CSV is live) applies there too.

## Phase 2 — as built

Shipped:

- `src/lib/csv.ts` — CSV reader/writer that round-trips byte-identically with Python's `csv` module. Verified against all four catalog files in the repo and against Python itself: `npm run test:csv`.
- `src/lib/github-catalog.ts` — Contents API client: `getFile` / `putFile` / `ensureStagingBranch` / `getStagingStatus` / `promoteStaging`. Stale-SHA writes surface as 409.
- `src/lib/runtime-env.ts` — the `getRequestContext().env` → `process.env` fallback, extracted from `access-auth.ts` so every consumer reads config the same way.
- `src/lib/admin-api.ts` — `requireAdmin()` (Access check + config check) and the error→status mapping shared by all `/admin/api/*` routes.
- `src/app/admin/api/watches/[id]/route.ts`, `src/app/admin/api/promote/route.ts` — the edit and promote endpoints.
- `src/app/admin/AdminCatalog.tsx` — inline editing, pending-changes banner, Promote button.
- `.github/workflows/regenerate-catalog.yml` — reruns the importer on `catalog-staging`.
- `scripts/mock-github.mjs`, `scripts/test-admin-api.mjs`, `scripts/dev-admin-mock.mjs` — an in-memory GitHub so the endpoints and UI can be exercised end to end without a token (`npm run test:admin-api`, `npm run admin:mock`).

**Correction 1 — the CSV this spec names is not the live one.** This document (and `scripts/edit-catalog-row.py`, and the importer's default) pointed at `catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29`. The live `src/data/watches.ts` is generated from `catalogo junio/CATALOGO RELOJES 6.10.2026` — that file reproduces it byte-identically; the April file regenerates to 42 watches instead of 77, silently deleting every listing whose photo filename the April slugs can no longer produce. The live CSV is now declared once in `scripts/_catalog-source.json`, which the importer, the local edit tool and the hosted admin all read. **Phase 3 must read it from there too** rather than hardcoding a path.

**Correction 2 — price cells have no single house format.** The April CSV wrote `" $1,700.00 "`; the June one writes `$1700`. `formatPriceCell` in the edit route reproduces the style of the cell it replaces instead of imposing one. `scripts/edit-catalog-row.py` still hardcodes the April format — harmless today only because the importer strips punctuation before parsing.

Also settled: the Pages project name (Open Question 2 below) is `panamatreasures-ecommerce`, on account `33dbf148af67da679f786bb131f21914`, which also owns the `panamatreasures.com` zone. `docs/hosted-admin-setup.md` has the corrected Access instructions.

## What already exists (Phase 1 — done, do not rebuild)

- `src/middleware.ts` — gates `/admin/*` via Cloudflare Access. Fails closed in production (403) when `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD` env vars are unset; open in dev.
- `src/lib/access-auth.ts` — `verifyAccessRequest(request)` and `getAccessConfig()`. Reads env via `getRequestContext().env` (NOT `process.env` — Pages dashboard vars are runtime bindings here). **Reuse this for every new endpoint below** — don't reimplement JWT verification.
- `src/app/admin/page.tsx` — read-only catalog grid, reads `watches` from `src/data/watches.ts` directly.
- `jose` is already a dependency (JWT verification).
- Production setup (Cloudflare Access application + env vars) is documented in `docs/hosted-admin-setup.md` — it's a dashboard task for the account owner, not code.

Original architecture reference: `docs/hosted-admin-plan.md`. **One correction to that doc's Phase 2/3 design, load-bearing for everything below** — read the next section before writing any code.

## Critical architecture fix: how catalog edits actually reach the live site

`docs/hosted-admin-plan.md` proposed reimplementing CSV parsing inside a Cloudflare Pages Function (Workers runtime — no Python). **Don't do that.** Here's why and what to do instead:

- The live site renders from `src/data/watches.ts`, which is **auto-generated** by `scripts/import-catalog-csv.py` from two sources: the CSV named in `scripts/_catalog-source.json` (columns `Marca,Referencia,Modelo,Size (MM),Movement,Caja,Papeles,Precio`; currently `catalogo junio/CATALOGO RELOJES 6.10.2026` — this spec originally named the stale April file, see Correction 1) and `scripts/_status-overrides.json` (a slug→status map, used only for `Sold`/`Reserved`, because status isn't a CSV column).
- The existing local tool (`scripts/edit-catalog-row.py`, called by `scripts/admin-server.mjs`) edits one of those two source files, then **shells out to rerun the importer** (`subprocess.run(['python3', 'scripts/import-catalog-csv.py'])`) to regenerate `watches.ts`/`watches.json`. Study `scripts/edit-catalog-row.py` in full — it's the exact behavior to replicate, just over the network instead of the filesystem:
  - `price`/`hasBox`/`hasPapers` → find the CSV row by `(Marca, Referencia)` matching the watch's `brand`/`reference` (case-insensitive on Marca), rewrite that one cell, rewrite the whole CSV file.
  - `status` → update `scripts/_status-overrides.json`'s `overrides[slug]` (delete the key entirely if setting back to `Available` — that's the default).
- **Cloudflare's edge runtime cannot run the Python importer.** Solve this with a GitHub Actions workflow, not by porting the importer to TypeScript:

  **New file `.github/workflows/regenerate-catalog.yml`**: triggers on push to a new long-lived branch `catalog-staging` when either `catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29` or `scripts/_status-overrides.json` changed. Runs `python3 scripts/import-catalog-csv.py` (same as the local tool), then commits the regenerated `src/data/watches.json` + `src/data/watches.ts` back to `catalog-staging` if they changed. Model this on the existing `.github/workflows/rank-tracker.yml`, which already does the "run a script, commit the result back" pattern with `permissions: contents: write`.

  This means the Cloudflare Pages Function admin backend's job is simple: **edit one CSV cell or one JSON key via the GitHub Contents API, commit to `catalog-staging`, and let GitHub Actions regenerate `watches.ts` automatically.** No CSV parser needs to be written for the edge runtime — write it once, in the Pages Function, in plain TypeScript (the CSV is small — 5.8KB, ~80 rows — parse/rewrite it as an array of arrays like the Python `csv` module does; a minimal RFC-4180 parser is enough, no library needed given the data has no embedded commas/quotes beyond the price column's existing `" $1,700.00 "` pattern which the Python `csv` module already round-trips faithfully — match that exactly).

## Phase 2 — data edits with staging preview

### Files to create

- `src/app/admin/api/watches/[id]/route.ts` — `POST` endpoint. Body: `{ field: 'price'|'hasBox'|'hasPapers'|'status', value: string }`. Looks up the watch by `id` in `src/data/watches.ts` (bundled at build time — safe to read for brand/reference/slug lookup even though the edit itself targets GitHub, not this file). Gated by `verifyAccessRequest` (403 if `!ok`).
- `src/lib/github-catalog.ts` — shared helpers:
  - `getFile(path, ref)` → GitHub Contents API `GET /repos/dr-p1n/panama_treasures/contents/{path}?ref={ref}`, returns `{ content: string (base64-decoded), sha: string }`.
  - `putFile(path, content, sha, branch, message)` → `PUT` to the same endpoint with the new base64 content and previous `sha`. **Must surface a 409 from GitHub as a 409 to the caller** (concurrent-edit conflict — see `docs/hosted-admin-plan.md`'s "Concurrency safety" section) rather than swallowing it.
  - `parseCsv(text)` / `serializeCsv(rows)` — minimal CSV parser/writer matching Python's `csv` module quoting behavior (quote a field only if it contains a comma, quote, or newline; double up embedded quotes). Round-trip-test against the real file before considering this done.
  - `ensureStagingBranch()` → `GET /repos/.../branches/catalog-staging`; if 404, create it from `main`'s current SHA (`POST /repos/.../git/refs` with `ref: refs/heads/catalog-staging`).
- Secret: `GITHUB_TOKEN` — fine-grained PAT, `contents: write` + `pull_requests: write` on this repo only. Cloudflare Pages env var, production only. **You cannot create this token yourself in this environment** unless you have dashboard/GitHub access under the account that owns the repo — if you don't, stop and hand back a request for it with these exact scopes, don't guess or use a broader token.
- `src/app/admin/api/promote/route.ts` — `POST`, gated the same way. `GET /repos/.../compare/main...catalog-staging` to show pending changes (or just do the merge directly for a v1 — the doc's UI nuance of "show pending changes first" is a Phase 4 polish item, not required for Phase 2 to be useful). Merge: `POST /repos/.../merges` with `{ base: 'main', head: 'catalog-staging' }`. A successful merge triggers the existing `.github/workflows/deploy.yml` automatically (no new deploy logic needed).

### UI

Extend `src/app/admin/page.tsx` (or split into a client component `AdminCatalogTable.tsx` if inline editing needs state) — add editable price/status/box/papers fields per row, each firing the `POST /admin/api/watches/[id]` endpoint above on save, with a visible "N pending changes on staging — [Promote to live]" banner that calls the promote endpoint. Reference `scripts/admin-ui/app.js` for the UX shape already validated locally (its Edit Row tab) — don't need to match it exactly, just don't reinvent the interaction model from scratch.

### Verification

- `npx tsc --noEmit`.
- Unit-test (or manually run once) the CSV parse/serialize round-trip against the actual `catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29` file — read it, parse it, serialize it back, diff against the original. Must be byte-identical before you trust it to do a real edit.
- End-to-end, against a real (or personal fork's) GitHub repo + token: edit a price via the API, confirm the CSV on `catalog-staging` changed, confirm the GitHub Action ran and `watches.ts` on `catalog-staging` reflects the new price, confirm the staging Cloudflare Pages preview (once that's configured — see Open Question 1 below) shows the new price, then promote and confirm `main` updated.
- Confirm a second edit with a stale SHA gets a 409, not silent data loss.

### Open questions for whoever builds this (resolve before or during Phase 2, don't guess silently)

1. **Staging preview URL**: `docs/hosted-admin-plan.md` assumes Cloudflare Pages is configured to deploy `catalog-staging` to a preview URL. Confirm this is turned on for the `panamatreasures` (name TBD — see below) Pages project; if not, that's a one-checkbox dashboard change for whoever owns the account, not code.
2. **Exact Pages project name**: `package.json`'s `pages:deploy` script uses `--project-name=panamatreasures-ecommerce`, but a fix commit on an abandoned branch (`claude/zealous-antonelli-82b506`, never merged) claims the correct name is `panamatreasures`. Neither could be verified from this session (Cloudflare account-auth mismatch). Confirm the real name before assuming either.

## Phase 3 — photo upload with AI background removal

### Reference pipeline (must match output, replace only the removal step)

`scripts/process-photo.py` is the exact pipeline to match: EXIF-transpose → background removal → alpha-sharpen (`low=80, high=180`: alpha below 80 → 0, above 180 → 255, linear scale between) → bbox-trim with 15px transparent padding → save as RGBA PNG. Port the sharpen + trim steps to TypeScript exactly as written there (they're pure pixel math, no ML, straightforward to port) — only the background-removal step changes.

### Files to create

- `src/app/admin/api/photo/route.ts` — `POST`, multipart or base64 image body. Gated by `verifyAccessRequest`.
  - Background removal: `env.AI.run('@cf/briaai/RMBG-1.4', { image: [...bytes] })` (Cloudflare Workers AI binding — this needs an `AI` binding added to the Cloudflare Pages project, same dashboard-access caveat as the D1 binding from the enquiries-tracking work: **cannot be added without account access**; document the binding requirement rather than skip verifying it exists).
  - Apply the ported alpha-sharpen + bbox-trim.
  - Commit the resulting PNG to `catalog-staging` at `public/images/watches/catalog/<slug>.png` via the same `github-catalog.ts` helpers from Phase 2 (base64-encode binary content for the Contents API — same endpoint, just binary payload instead of text).
- UI: a "Photo Review" tab in the admin page — drag-and-drop upload, before/after preview, approve → calls the endpoint above. Reference `scripts/admin-ui/app.js`'s existing Photo Review tab (already built for the local tool) for the interaction pattern.

### Verification

- A/B test against `rembg` (the Python baseline) on 5 sample watches — the doc's own bar for "is the AI model good enough" (`docs/hosted-admin-plan.md`, Open Question 3). If `@cf/briaai/RMBG-1.4` quality is clearly worse, don't silently ship it — flag it and consider the doc's fallback (accept only pre-processed transparent PNGs, skip the AI step).
- Confirm the committed PNG actually has a transparent background (check the alpha channel isn't just uniformly 255).

## Phase 4 — polish

- **Audit log**: `GET /repos/.../commits?sha=catalog-staging&path=...` (GitHub's commit history already has everything needed — author email, timestamp, file, message. Don't build a separate log store) rendered as a simple list in the admin UI.
- **Undo**: revert one specific commit on `catalog-staging` without losing other pending edits — `git revert <sha>` via GitHub's API is not directly exposed; the practical approach is `POST /repos/.../contents/{path}` restoring that file's content from the commit *before* the one being undone (fetch that prior version via `GET .../contents/{path}?ref={parent_sha}`), same conflict-safe SHA mechanism as every other write in this doc.
- Both are genuinely optional polish per the original doc — do Phases 2 and 3 first and confirm they're solid before spending time here.

## General notes for whoever builds this

- **Every new endpoint must call `verifyAccessRequest` from `src/lib/access-auth.ts` and return 403 on `!ok`.** Don't add a second auth mechanism.
- **Every GitHub write must handle the 409 conflict case** and surface it to the UI, not swallow it — this is explicitly called out in `docs/hosted-admin-plan.md`'s "Concurrency safety" section and is cheap correctness for 2 users.
- **Don't touch `main` directly from any admin endpoint** except the promote endpoint's merge call. All edits land on `catalog-staging` first.
- If you hit a wall that needs Cloudflare dashboard access, a GitHub token with specific scopes, or any other credential/account action you don't have — **stop and document exactly what's needed and why**, the way `docs/hosted-admin-setup.md` and `docs/enquiries-tracking-setup.md` do for the equivalent blockers in this project's history. Don't guess at account-specific values (project names, IDs) and don't use broader credentials than the minimum scope stated above.
