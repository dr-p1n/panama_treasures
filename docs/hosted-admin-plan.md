# Hosted Catalog Admin — Implementation Plan

## Context

The local `npm run admin` GUI (delivered in the prior session) lets you do photo reviews, full-catalog scans, and per-row edits on your laptop. This plan covers the next deliverable: **host the same admin tool on Cloudflare so it's accessible from any device** (your phone at the shop, Dario's tablet, etc.), with **staging previews before changes go live**.

The end state: you log in at `admin.panamatreasures.com`, make a price change or upload a new photo, see the result on a staging URL, then click "Promote to Live" — production rebuilds and the change is on the public site within ~90 seconds.

---

## Architecture Overview

```
┌────────────────────────┐       ┌──────────────────────────┐
│ admin.panamatreasures  │  →    │ Cloudflare Access        │
│ .com  (the admin UI)   │       │ (Google login allowlist) │
└─────────┬──────────────┘       └──────────────────────────┘
          │ HTTPS
          ▼
┌──────────────────────────────────────────────────────────┐
│ Cloudflare Pages Functions (admin backend)               │
│  • GET  /api/watches          → reads watches.json       │
│  • POST /api/watches/:slug    → patches CSV via GitHub   │
│  • POST /api/photo            → rembg via Workers AI →   │
│                                  commits PNG via GitHub  │
│  • POST /api/promote          → merges staging → main    │
└─────────┬────────────────────────────────────────────────┘
          │ GitHub Contents API
          ▼
┌──────────────────────────────────────────────────────────┐
│ GitHub repo: panama_treasures                            │
│  ┌─────────────┐   admin commits   ┌──────────────────┐  │
│  │ main branch │  ◄─── merge ───── │ staging branch   │  │
│  │ → live site │                   │ → staging preview│  │
│  └─────────────┘                   └──────────────────┘  │
└──────────────────────────────────────────────────────────┘
          │
          ▼
┌──────────────────────────────────────────────────────────┐
│ Cloudflare Pages auto-deploy (already configured)        │
│  • main    → https://panamatreasures.com                 │
│  • staging → https://staging.<project>.pages.dev         │
└──────────────────────────────────────────────────────────┘
```

**Key design choice:** every edit becomes a git commit on a `catalog-staging` branch. The site itself doesn't change — it still builds statically from `src/data/watches.ts` and PNGs in `public/images/`. The admin app is just a typed, authenticated remote control for the importer + git.

This means:
- Source of truth stays in git. Every change is auditable, revertable, and survives any admin-tool outage.
- The live site never depends on the admin tool being up.
- The staging preview is the *real* site, not a simulation — what you see is what you'll get.

---

## Components

### 1. Auth — Cloudflare Access

- **Cost**: Free for ≤50 users
- **Identity provider**: Google login (you already have `julioernestolv@gmail.com` + `Darioberbeyc@panamatreasures.com`)
- **Setup**: Cloudflare dashboard → Zero Trust → Access → Applications → "Add an application" → choose `admin.panamatreasures.com` → allowlist the two emails
- **How it feels**: visit `admin.panamatreasures.com`, get bounced to Google sign-in, get redirected back if you're allowlisted, see the admin UI. Sessions last 24h by default.

### 2. Frontend — same UI, hosted

Move `scripts/admin-ui/{index.html, app.js, style.css}` to `admin/` (a separate Cloudflare Pages project, OR same project with a `/admin` route gated by Access). Same vanilla-JS SPA, same three tabs.

**One new tab: "Promote"** — shows pending changes on the staging branch vs main, with a single "Promote to live" button.

### 3. Backend — Cloudflare Pages Functions

Replace `scripts/admin-server.mjs` (Node) with Pages Functions in `admin/functions/api/*.ts`. The runtime is Cloudflare Workers (not Node), so:

| Local tool's mechanism | Hosted equivalent |
|---|---|
| `fs.readFile('watches.json')` | `fetch('https://raw.githubusercontent.com/.../watches.json')` |
| `fs.rename` / `fs.unlink` for staged photos | GitHub Contents API: `PUT /repos/.../contents/<path>` on staging branch |
| `subprocess.run(['python3', 'edit-catalog-row.py'])` | Read CSV via GitHub API → modify in-memory → commit via GitHub API → trigger Cloudflare Pages deploy |
| `rembg` Python ML model | Cloudflare Workers AI: `@cf/briaai/RMBG-1.4` (background-removal model, hosted) |

### 4. Image processing — Cloudflare Workers AI

- **Model**: `@cf/briaai/RMBG-1.4` (or `@cf/u2net/u2netp` depending on quality testing)
- **Cost**: Free tier covers ~10,000 image-seconds/day. A 1024×1024 image is ~1 second. Plenty for catalog work.
- **Pipeline**: upload raw JPG/PNG → Worker calls `env.AI.run('@cf/briaai/RMBG-1.4', { image: bytes })` → returns image with alpha channel → small JS function does alpha-sharpen + bbox-trim → committed to staging branch as `<slug>.png`
- **Fallback**: if AI quality is worse than `rembg`, expose an upload endpoint for "pre-processed PNGs only" and skip the AI call — admin still works, you just pre-process locally

### 5. Staging branch workflow

- A long-lived branch `catalog-staging` exists in the repo
- Every admin edit commits a single change to `catalog-staging` (CSV row update, status JSON change, or PNG upload)
- Cloudflare Pages is configured to deploy `catalog-staging` to a stable URL: `staging.<project>.pages.dev` (or `staging.panamatreasures.com` via a custom subdomain in Cloudflare DNS)
- The admin UI shows the staging URL prominently; you click it, see the site exactly as it'll look, then come back and hit "Promote"
- "Promote" = `POST /repos/.../merges` with `base: main, head: catalog-staging` via GitHub API
- Production deploy fires automatically from the main-branch push

### 6. Concurrency safety

GitHub's Contents API requires the previous file SHA when updating. The admin will:
- Read `watches.json` (or CSV) along with its SHA
- Show edits in the UI
- On Save, send the SHA back; GitHub rejects with 409 if someone else edited first
- The UI surfaces the conflict: "Dario also edited this watch — refresh to see his change"

For 2 users this is mostly defensive, but it's cheap correctness.

---

## Deliverables (phased)

Recommended build order — each phase is independently shippable.

### Phase 1 — Auth + read-only catalog (small)

- Set up Cloudflare Access on a new subdomain `admin.panamatreasures.com`
- Deploy a stripped-down version of the existing admin UI: only the Eval Grid tab works, reads `watches.json` via GitHub raw
- **Outcome**: you can log in from anywhere and see the current catalog. No write capability yet.
- **Effort**: ~3 hours

### Phase 2 — Data edits with staging preview (core)

- Add the "Edit Row" tab back, wired to GitHub API
- Create + maintain the `catalog-staging` branch
- Add "Promote" tab showing pending changes and a button
- Configure Cloudflare Pages to deploy the staging branch to a known URL
- **Outcome**: you can edit price/status/box/papers from your phone, preview on staging URL, promote when ready
- **Effort**: ~6-8 hours

### Phase 3 — Image upload with AI processing (the impressive one)

- Add the "Photo Review" tab with drag-and-drop upload
- Wire to Cloudflare Workers AI for background removal
- Add alpha-sharpen + bbox-trim in JS (works the same as the Python pipeline)
- Commit the processed PNG to `catalog-staging`
- **Outcome**: take a photo of a new watch on your phone, drop it in, see it processed and staged
- **Effort**: ~4-6 hours (mostly AI quality tuning vs `rembg` baseline)

### Phase 4 — Polish (optional)

- Audit log: "Dario changed Rolex Datejust price from $14,500 to $14,000 on 2026-05-19 14:32" (read from git log)
- Push notifications when staging deploy is ready
- Undo: revert a specific commit on `catalog-staging` without losing other pending edits
- **Effort**: ~3-4 hours

---

## Cost (monthly, recurring)

| Service | Cost | Notes |
|---|---|---|
| Cloudflare Pages (admin app) | $0 | Free tier covers everything at this scale |
| Cloudflare Access | $0 | Free for ≤50 users |
| Cloudflare Workers AI | $0 | Free tier: 10k Neurons/day; catalog work is well under that |
| Cloudflare DNS (admin subdomain) | $0 | Already on Cloudflare |
| GitHub API | $0 | 5,000 authenticated requests/hour; you'll use maybe 20/day |
| R2 storage | $0 | Not used in this design (kept simple) |
| **Total** | **$0/mo** | |

The hosted version is genuinely free at this scale. The only spend is the one-time build effort.

---

## Files to be created / modified

### New (admin project — could be a separate Pages project or sub-route)
- `admin/index.html`, `admin/app.js`, `admin/style.css` — ported from `scripts/admin-ui/`
- `admin/functions/api/watches.ts` — GET (read GitHub), POST (commit edits)
- `admin/functions/api/photo.ts` — POST (Workers AI background removal + commit)
- `admin/functions/api/promote.ts` — POST (merge staging → main)
- `admin/functions/_middleware.ts` — Cloudflare Access JWT validation
- `admin/wrangler.toml` — Pages project config

### Modified
- `next.config.mjs` — no change (site stays as-is)
- Cloudflare Pages project settings: add `catalog-staging` as a "preview deployment" branch

### Created on GitHub (one-time)
- `catalog-staging` branch (created from main, kept long-lived)

### Secrets in Cloudflare Pages env
- `GITHUB_TOKEN` — a fine-grained personal access token with `contents: write` and `pull_requests: write` on this repo only
- `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_DEFAULT_BRANCH` — set to your repo

---

## Open questions to resolve before Phase 2

1. **Subdomain or path?** `admin.panamatreasures.com` (separate Pages project, cleanest) vs `panamatreasures.com/admin/` (same project, Access-gated). Both are equivalent in security; subdomain is cleaner because Access policies are per-host. **Recommendation: subdomain.**
2. **Who can promote?** Both you and Dario, or only you? Cloudflare Access can enforce different policies on `POST /api/promote` vs read endpoints. **Recommendation: both for now; revisit if Dario accidentally promotes drafts.**
3. **What happens if AI background removal looks worse than `rembg`?** Either tune the JS post-processing more aggressively, or fall back to "you process locally, upload the transparent PNG, skip the AI step." Decide after Phase 3 testing.
4. **Branch protection on main?** Once Phase 4 ships, consider requiring the admin tool to be the only way to merge to main (block direct pushes). Currently your Cloudflare deploy script pushes directly. Decide whether that workflow needs to change.

---

## Verification checklist (before declaring each phase done)

**Phase 1:**
- [ ] `admin.panamatreasures.com` loads after Google login; bounces to login if not authenticated
- [ ] Eval Grid shows all 72 watches with photos + data
- [ ] Logging out from Google immediately invalidates the admin session

**Phase 2:**
- [ ] Editing price commits a single file (`catalogo mayo/...`) to `catalog-staging`
- [ ] Editing status commits to `scripts/_status-overrides.json` on `catalog-staging`
- [ ] Staging preview URL reflects the change within ~90s
- [ ] "Promote" merges to main without losing the staging branch (it's still there for next edits)
- [ ] Concurrent edits trigger a clean 409 + UI message, not data corruption

**Phase 3:**
- [ ] Uploading a JPG runs through the AI + post-processing pipeline and the result has transparent background
- [ ] Side-by-side comparison shows current vs staged photo correctly
- [ ] Approving a photo commits the PNG to `catalog-staging` as `<slug>.png`
- [ ] PNG quality matches the existing `rembg` baseline (subjective — A/B test on 5 sample watches)

**Phase 4:**
- [ ] Audit log shows last 50 changes with timestamp, actor (Google email), file, action
- [ ] Undo on a staging commit removes only that change, preserving other pending edits

---

## What this is NOT replacing

- The local `npm run admin` tool stays — useful for offline work, bulk photo cleanup before a release, or any case where you want to script changes without going through the GUI
- The Python importer (`scripts/import-catalog-csv.py`) stays — both the hosted admin and the local tool call it (transitively or directly) for catalog regeneration
- The Cloudflare Pages auto-deploy from `main` stays — no change to the production pipeline; the hosted admin just *feeds it* through a staging branch instead of direct pushes

The hosted admin is additive: a remote control on top of the existing pipeline, not a replacement for it.

---

## Future direction: multi-channel publishing (Phase 5+)

Once Phases 1-4 are running, the hosted admin becomes the natural place to manage listings on **Chrono24, eBay, WatchBox, Bezel**, and other marketplaces. The catalog already lives in a structured form (CSV + watches.json + transparent-PNG photos); the admin just needs per-channel adapters.

### How the existing architecture supports this without rework

The single CSV stays the source of truth. Each marketplace gets its own **exporter** that reads the catalog and produces what that channel needs:

```
                          ┌─ panamatreasures.com (already shipping)
                          │
catalog CSV ──► importer ─┼─ chrono24-export.csv      (CSV-based dealer upload)
                          │
                          ├─ ebay listing API         (programmatic, real-time)
                          │
                          ├─ watchbox feed.json       (whatever format they want)
                          │
                          └─ instagram caption draft  (for manual posting)
```

This is the same shape as the existing `scripts/import-catalog-csv.py` → `watches.ts` pipeline. Each new channel is a new emit function next to the JSON sidecar.

### What each channel needs (per watch)

The catalog already has the *core* fields needed (brand, model, ref, size, movement, price, box, papers, status). Channel-specific additions:

| Field | Used by | Notes |
|---|---|---|
| `publishTo: ["chrono24", "ebay"]` | All exporters | Per-watch checkboxes in admin; default: panamatreasures only |
| `chrono24Sku` | Chrono24 | Generated on first export, persists across edits |
| `ebayItemId` | eBay | Set by eBay API on first listing |
| `priceChrono24`, `priceEbay` | Per-channel overrides | If empty, falls back to `priceUsd` |
| `descriptionChrono24` (ES + EN) | Chrono24 | Their content style differs from your site copy |
| `imageVariants` | Chrono24 (≥800×800), eBay (max 12 images) | Generated from the master transparent PNG with background composited (white, gray, or navy) |

These get added as new optional columns in the CSV and new fields in `watches.json`. The site doesn't render them — they're channel-specific metadata.

### New admin features (Phase 5)

- **Channel selector per watch**: checkboxes for "Publish to: ☐ panamatreasures.com ☐ Chrono24 ☐ eBay ☐ Instagram"
- **Channel-specific price override**: optional fields next to the base USD price
- **Channel preview tabs**: "How this watch will look on Chrono24" — render their listing layout from your data + their CSS conventions
- **Per-channel push**: "Publish to Chrono24" button generates the export and either downloads the CSV (for manual dealer-portal upload) or POSTs to their API if you have Direct access
- **Sync status**: per-watch indicator showing "✓ Live on Chrono24 since 2026-06-12, last updated 2 days ago"

### Channel-by-channel implementation cost

| Channel | API access? | Implementation | Effort | Recurring cost |
|---|---|---|---|---|
| **Chrono24 (dealer CSV)** | Self-serve via dealer portal | Generate `chrono24-export.csv` matching their column spec, daily download + manual upload | ~6h | $0 + Chrono24 dealer fee (~€49+/mo for "Trusted Seller") |
| **Chrono24 Direct API** | Paid tier (~€500/mo+) | Real-time sync of listings + price changes | ~12h | Their plan |
| **eBay** | Free dev account | Real-time listing via Trading API; supports unlimited listings under their fee structure | ~16h | eBay's listing/sale fees only |
| **WatchBox / Bezel** | Consignment model, mostly manual | Generate a per-watch "submission packet" PDF with photos + specs | ~4h | Their consignment cut on sales |
| **Instagram (caption draft)** | None needed (manual posting) | Generate a copy-pasteable caption with watch details + relevant hashtags | ~2h | $0 |

### Architectural payoff

Building the hosted admin as designed in Phases 1-4 **already does 80% of the work** for multi-channel. The remaining 20% per channel is just the format-specific exporter, because:

- Catalog data is already structured (CSV + JSON)
- Photos are already in a consistent, processable form (transparent PNG)
- Auth + audit + edit workflow already exist
- Staging-preview workflow already exists (and applies just as well to "preview the Chrono24 listing" as it does to "preview the site")

This is the difference between hand-keying every watch into 4 marketplaces (~30 min/watch × 4 channels × 72 watches = ~144 hours of repeat work per major catalog refresh) and editing once in the admin → pressing 4 buttons. **It's the same workstation, just with more output channels.**

### When to start Phase 5

After Phase 4 ships AND you've decided which marketplaces are worth the effort. Don't pre-build adapters for channels you're not committed to. Suggested order based on Panama Treasures' likely customer mix:

1. **Chrono24 CSV export** first — biggest luxury-watch marketplace, lowest API barrier
2. **Instagram caption generator** — cheap, you're presumably already posting there
3. **eBay** — only if you're committed to that channel's lower-end mix
4. **WatchBox / Bezel** — only after a relationship with each platform is established

Each is a Phase 5.X — independent, billable.
