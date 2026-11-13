# Panama Treasures — gameplan: catalog, admin/CRM, quote pipeline, Buril + Quilate

Status: **draft for Julio, 2026-11-12; Decision 1 settled and Phases 0–1 specced
2026-11-13.** Nothing here is built. Sizes are S (one
session), M (two or three), L (four or more); no dates, because the Excel, the
Access app and Dario's approvals are all outside our hands.

## What we are building, in one paragraph

One inventory — watches, jewelry, gemstones — kept in a database instead of a
spreadsheet. The public site reads it, so it is indexed and carries local SEO.
Dario edits it from a phone. Clients pick what interests them (watches, jewelry,
gems, brands, price band) and get a **dated catalog**: a shareable page that shows
what is available *as of now* and what sold since. From that page they ask for a
quote, which lands in a lead log Dario works. Buril and Quilate are free public
reading tools whose anonymous results feed the same database, so the same data
that markets the shop also tells Dario what people are asking about.

## Where we start from (read from the repo, not assumed)

- Catalog is `CSV → scripts/import-catalog-csv.py → src/data/watches.ts/json`,
  built statically. Every price change is a git commit and a ~90 s redeploy.
  Watches only; the `Watch` type has no jewelry or gem fields.
- `/admin` exists and is sealed (403) until the Cloudflare Access app and
  `CF_ACCESS_*` / `GITHUB_TOKEN` vars exist. It edits CSV cells through the GitHub
  Contents API on a `catalog-staging` branch. `/portal` is the ungated demo.
- Enquiries: `/api/go/whatsapp` logs to a D1 `enquiries` table that **does not
  exist yet** (no database, no binding), so logging silently no-ops.
- Buril and Quilate exist on branch `claude/quilate-mvp-panama-97f601`
  (`df745ac`, **not merged**): two engines, versioned rubric tables, anonymous
  `visits`/`readings`, `contacts`, `wa_clicks`, `monthly_metrics`, and content
  tables (`people`, `pages`, `notes`, `episodes`, `market_readings`) where nothing
  is public until `status = 'approved'`. All seed copy is a DATRUM draft awaiting
  Daniel and Dario (`SEED_REVIEW.md`). *I read the migration headers and the seed
  review only, not the engine code.*
- Hard constraints that carry over: schema layer in `src/lib/schema.ts`; no
  `Review`/`AggregateRating` markup; Mozilla A+ CSP via `scripts/inject-csp.mjs`;
  env read via `getRequestContext().env`; D1/R2 must be created in account
  `33dbf148…` (the production one); never force-push `main`.

## The shape: four modules, one deployment, one small Worker

You asked for four Worker apps. I would not make four deployments. Separate
Workers earn their keep only where the trigger or runtime differs, and here only
one thing does. Recommended:

```
                 panamatreasures.com  (existing Next app on Pages)
  ┌───────────────────────────────────────────────────────────────────┐
  │ public: /collection /jewelry /gemstones  (prerendered snapshot)   │
  │         /c/<token> /q/<token> /quilate /buril   (live from D1)    │
  │ admin:  /admin  inventory · leads · content · rubric   (Access)   │
  │ api:    /api/quote  /api/go/whatsapp  /api/buril  /api/quilate    │
  └──────────────┬──────────────────┬────────────────────┬────────────┘
                 │ D1 (one DB)      │ R2 (photos)        │ queue
                 ▼                  ▼                    ▼
        inventory · leads ·    jewelry/gem photos   pt-jobs Worker
        catalogs · quotes ·    (watches stay in     cron: reviews sync,
        rubric · readings      repo until moved)    digests, rollups, alerts
```

1. **Jewelry + gemstones catalog** — routes and tables in the main app.
2. **Admin + CMS** — the existing `/admin`, extended; same app, same Access gate.
3. **Catalog → quote → lead log** — API routes plus tables; notifications go
   through the jobs Worker.
4. **Buril + Quilate** — the branch's engines as a shared module, tables in the
   same D1 (so a reading, a lead and an enquiry can join on `code`).

`pt-jobs` is the only new Worker: cron plus a queue consumer. The Google reviews
sync could move there later; it works fine as a GitHub Action today.

Why not four apps: SEO equity stays on one host (subpaths, not subdomains), the
CSP/schema layer is written once, and cross-module joins (reading → lead → sale)
stay in one database instead of four.

## Decision 1 — D1 is the source of truth (SETTLED 2026-11-13)

Julio chose D1. The first draft of this section also proposed rendering the
public pages from D1 at request time. **Writing the Phase 1 spec showed that
half is a bad trade, so it changed.** What is decided and what changed:

- **Decided:** every edit — price, status, new piece — is a D1 write. The CSV, the
  `catalog-staging` branch and the GitHub-Contents editing path stop being how
  inventory is edited.
- **Changed — public SEO pages stay prerendered, from a snapshot exported out of
  D1 at publish time.** Reasons, all measured in the repo:
  - Fourteen files import `watches` directly (home, collection, brand, product,
    compare, sitemap, schema, FAQ data, and client components that compute from
    it at module scope, e.g. `ALL_BRANDS` in `CollectionClient`). Per-request D1
    reads would mean refactoring all of them and moving data across the
    server/client boundary.
  - `npm run test:jsonld` and `inject-csp.mjs` both work on built HTML, so
    request-time pages would lose both guards (JSON-LD validation, the A+ CSP).
  - A deploy takes about 2 min 15 s (recent CI runs). A "Sold" flip reaching the
    public pages in about 2–3 minutes is acceptable for a shop that closes sales
    over WhatsApp. The pages also keep serving if D1 is down.
- **Live reads from D1 are reserved for pages that are personal or must be
  current:** `/c/<token>` (dated catalog), `/q/<token>` (quote), the admin, lead
  and reading APIs. These are new routes, so nothing existing is refactored.
- **What it costs:** the public pages lag a status change by one deploy.
  Mitigation: the dated catalog is the live surface and says so. If that lag ever
  hurts, request-time rendering can be added later behind the same data layer.
- **What changes about git:** it stops being the *editing* path but stays the
  *published-snapshot* record: the publish job commits the regenerated
  `watches.ts/json` and tombstone redirects to `main`. `item_events` in D1 is the
  edit audit trail (price changes, sold, reserved, who, when) and delivers the
  "audit + undo" of the old admin plan.
- **Housekeeping:** `/portal` mirrors the admin's edit rules (`DemoState.tsx`);
  update it when the rules change, and keep unbuilt phases labelled unbuilt.

## Data model (sketch — to be settled in Phase 1)

Typed side tables rather than one JSON blob, because we filter on these fields
(D1 cannot index into JSON well):

- `items(id, kind watch|jewelry|gem, slug, status Available|Reserved|Sold,
  price_usd, title_es, title_en, description_es, description_en, photos, featured,
  created_at, updated_at, sold_at)`
- `watch_specs` (brand, model, reference, movement, size_mm, box, papers) — the
  current `Watch` fields.
- `jewelry_specs` (type, metal, karat, weight_g, stones, designer/brand, size).
- `gem_specs` (species, carat, cut, color, clarity, origin, treatment,
  certificate_lab, certificate_no).
- `item_events` (item_id, field, old, new, actor, at).
- Leads and quotes **extend Arqueo's `contacts`** rather than adding a second lead
  table: `catalogs(id, token, filter, created_at, contact_id?)`,
  `quotes(id, token, contact_id, catalog_id?, status, expires_at)`,
  `quote_lines(quote_id, item_id, price_at_quote, title_snapshot)`. I have not
  read `0003_arqueo.sql` in full; confirm column fit before committing to this.

Copy rule for gems and jewelry: certificate, origin, treatment and authenticity
fields are optional and **render only when Dario has entered them**. No claim
appears that he has not confirmed (same rule as the removed "International
Luxury Board" seal).

## Phases

### Phase 0 — blockers (all on you or Dario; nothing to build)

Each item says who does it and what "done" looks like.

1. **The watches Excel** (Julio/Dario). Done: the file is in `catalogo octubre 19/`
   or I have a path. Decides which pieces stay on the site; the first D1 import
   should be from the Excel, not the PDF-built CSV.
2. **Create the D1 database and R2 bucket in account `33dbf148…`** (Julio, 5 min):
   ```bash
   export CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914
   npx wrangler d1 create pt-inventory
   npx wrangler r2 bucket create pt-photos
   ```
   Done: `d1 create` prints a `database_id`; send it to me (it is an identifier,
   not a secret). Wrong account is the classic trap here — the other account
   (`Panamatreasurestech@gmail.com`) is not production.
3. **Bind it to the Pages project `panamatreasures-ecommerce`** (Julio): dashboard
   → Workers & Pages → the project → Settings → Bindings → add D1 database,
   variable name `DB`, for Production → pick `pt-inventory`. Bindings apply per
   deployment, so nothing changes until the next deploy.
   *Do not add a `wrangler.toml` to do this.* The repo has none today, and I
   believe a wrangler config would take over the project's bindings and compat
   flags from the dashboard; confirm the project's existing compatibility flags
   before ever adding one.
4. **CI credentials** (Julio):
   - The existing `CLOUDFLARE_API_TOKEN` secret must also be allowed to read and
     write D1 on that account (the exporter and the migrations run in CI). Check
     what permissions it has today; add D1 edit rather than creating a second
     token if the dashboard allows it.
   - A **fine-grained GitHub PAT with only "Actions: read & write"** on this repo,
     stored as the Pages runtime variable `GITHUB_DISPATCH_TOKEN`. It lets the
     admin trigger the publish workflow. It is a much smaller grant than the
     `contents: write` token the old admin plan needed. (A push by a workflow's
     own token cannot trigger another workflow; an API dispatch can.)
5. **The Cloudflare Access app** for `panamatreasures.com/admin*` +
   `CF_ACCESS_TEAM_DOMAIN` / `CF_ACCESS_AUD` (`docs/hosted-admin-setup.md`).
   Dario/account-owner task; this is also the existing blocker. Without it the
   admin stays 403, so Phase 2 cannot be used even once built.
6. **Daniel and Dario work through `SEED_REVIEW.md`** for Buril/Quilate (needed
   only for Phase 6; start early, it is slow).
7. **Dario answers four questions** (a voice note is enough): does the shop stock
   jewelry and gems now and about how many pieces; is there a list or photo set
   for them; who marks pieces Sold and how fast; WhatsApp or email for lead alerts.

### Phase 1 — inventory core in D1, public site unchanged (M–L)

**Status 2026-11-13: tasks 1–5 below are built and tested locally on branch
`feat/d1-inventory-core`, uncommitted. Not run against a real D1 (Phase 0 steps 2–4
are still needed). Task 6 waits on the same.**

Goal: the same 70-ish watches, same URLs, same HTML, but edited in D1. **Smallest
change that makes D1 the source of truth: keep the existing Python importer as the
generator and change only what feeds it.**

**Design**

```
admin / script ──write──► D1 (items, watch_specs, item_events, meta)
                                   │  publish workflow (dispatch / manual)
                                   ▼
              export D1 → temp CSV (+ Id, Slug columns) + status overrides
                                   ▼
              scripts/import-catalog-csv.py  (unchanged emitters)
                                   ▼
        watches.ts · watches.json · public/_redirects · next.config.mjs
                                   ▼ commit to main (bot) ─► build ─► deploy
```

**Things found in the importer that the spec has to respect**
- **Ids are positional** (`pt-{n:03d}` from CSV row order after filtering) and
  slugs get `-2` suffixes by collision order. In D1, ids and slugs must be
  **assigned once and never reused**: enquiries, compare links and Search Console
  all key on them. So the importer gets two backward-compatible optional columns
  (9th `Id`, 10th `Slug`); when present it uses them, otherwise today's behaviour.
  The legacy 8-column CSV keeps working.
- **The importer drops pieces** with no real photo, a price outside $50–$50,000,
  an excluded brand, or no model. D1 stores everything; the admin must show a
  "not on site: no photo / price out of range" badge so a saved piece that is
  missing from the site is explained, not a mystery.
- **Tombstones**: pieces removed from the catalog get a 301 to their brand page,
  written to `public/_redirects` and mirrored into `next.config.mjs` (the
  `_redirects` file is shadowed on Cloudflare). The importer diffs against the
  committed `watches.ts`, so the publish job **must commit its output back to
  `main`**, or older tombstones are lost on the next run.
- **Sold URLs 404 today (confirmed from the code, not yet on the live site).**
  `product/[slug]` has `dynamicParams = false` and builds only Available pieces;
  tombstones cover only *removed* pieces. A Sold piece stays in `watches.ts` but
  has neither a page nor a redirect, so every sale adds a 404 to Search Console.
  Fixing it is not a one-liner: a Sold-piece redirect would shadow the page if the
  piece later goes back to Available, so the tombstone block must also drop the
  entry on that flip. Left out of Phase 1 on purpose; do it before sales volume
  makes it matter.
- **Stale data found and fixed on the way:** the committed `watches.json`/`.ts`
  had out-of-date `imageSizes` for two pieces (Chopard Happy Sport, Charriol
  Celtica) — their photos were re-normalized to 800×800 after the brand swap but
  the importer was not re-run. The round-trip test needs a faithful baseline, so
  the regenerated files go in as their own commit first.

**Schema (migration `0001_inventory.sql`; only what watches need today —
jewelry/gem tables arrive with Phase 3)**
- `items(id TEXT PK, kind, slug UNIQUE, status, price_usd, sort_order, created_at,
  updated_at, sold_at)` — `id` like `pt-001`; future `pj-…` jewelry, `pg-…` gems.
  (`featured` is not stored: the importer derives it from `FEATURED_REFS` and no
  current piece matches. It becomes a column when the admin can set it.)
- `watch_specs(item_id PK→items, brand, model, reference, movement, case_size_mm,
  has_box, has_papers)` — exactly the CSV's eight columns.
- `item_events(id, item_id, field, old_value, new_value, actor, at)`.
- `meta(key PK, value)` — `last_change_at`, `last_published_at`.
- Migration numbering: there is nothing applied anywhere yet, so renumber freely.
  Inventory takes `0001`–`0003` (the third moves `db/schema.sql`'s `enquiries`
  table in); the Quilate branch's `0001`–`0004` become `0004`–`0007` when merged.

**Tasks, in order**
1. **Built:** `migrations/0001_inventory.sql`, `0002_events_meta.sql`,
   `0003_enquiries.sql`, validated by loading them into SQLite. Apply with
   `npx wrangler d1 migrations apply pt-inventory --remote --config wrangler.d1.toml`.
   `wrangler.d1.toml` is deliberately not named `wrangler.toml`, so
   `wrangler pages deploy` will not discover it and take over the Pages bindings;
   it needs the `database_id` filled in (Phase 0 step 2). (S)
2. **Built:** `scripts/seed-d1-from-watches.py` — `watches.json` to D1,
   **preserving ids and slugs**; every statement is `INSERT OR IGNORE`, so
   re-running never overwrites a later edit. Writes SQL for `wrangler d1 execute
   --file`, or loads a local SQLite file directly. (S)
3. **Built:** `scripts/export-d1-to-csv.py` — reads D1 (the Cloudflare REST query
   endpoint with `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `D1_DATABASE_ID`,
   so no wrangler config is needed in CI; or `--sqlite` for tests), writes the
   10-column CSV and the `overrides` map in `_status-overrides.json`; refuses to
   export an empty catalog. The importer now honours the optional `Id`/`Slug`
   columns; the legacy 8-column CSV behaves exactly as before. *The REST call has
   not been run against the real API.* (M)
4. **Built — the acceptance gate:** `npm run test:d1-roundtrip` seeds a throwaway
   SQLite from the same migrations, then checks (A) unchanged D1 regenerates
   `watches.ts`, `watches.json`, `public/_redirects` and `next.config.mjs`
   byte-identical; (B) a price edit changes only that price; (C) a Sold flip
   changes only that status; (D) deleting a piece keeps every other id and writes
   a tombstone. All four pass. Checked that it can fail: with the Id/Slug columns
   removed from the export, D fails (ids shift). It restores the files it touches. (M)
5. **Built, untested in CI:** `.github/workflows/publish-inventory.yml`
   (`workflow_dispatch`; the admin will dispatch it in Phase 2): runs the
   round-trip test first, exports D1, runs the importer, commits the snapshot to
   `main` if it changed, then dispatches the existing `deploy.yml` (no duplicated
   build steps). Concurrency group `inventory-publish` collapses quick edits into
   one pending run. Needs the `D1_DATABASE_ID` repo variable and a
   `CLOUDFLARE_API_TOKEN` that can use D1. It does not yet write
   `meta.last_published_at` back to D1 (Phase 2). (M)
6. Enquiries: apply `0003_enquiries.sql`, so `/api/go/whatsapp` starts logging
   (the `DB` binding from Phase 0 is all it was waiting for). Verify with one
   real click and `wrangler d1 execute pt-inventory --remote --command "SELECT *
   FROM enquiries"`. (S)
7. `/catalog.json`, `/llms.txt`, sitemap: **no change** — they still generate from
   `watches.ts` at build. (Nothing to do; listed so nobody rewrites them.)

**Exit criteria**
- Round-trip test passes (byte-identical outputs).
- A manual `publish-inventory` run on an unchanged D1 produces **no diff and no
  commit** (idempotent), and the deployed site matches the current one.
- Editing one price in D1 (by `wrangler d1 execute`) then publishing changes that
  price on the live product page and nothing else; the `item_events` row exists.
- `npm run build` + `npm run test:jsonld` show "pages with JSON-LD: 99" (or the
  new count), Observatory still A+, enquiry rows appearing.
- Rollback is trivial: the committed snapshot in git is still a complete, valid
  catalog, and the old CSV path still works until Phase 2 removes it.

**Out of scope for Phase 1** (deliberately): the admin UI (Phase 2), photo
upload and R2 (Phase 2), jewelry and gems (Phase 3), moving watch photos out of
`public/images`. Until Phase 2 ships, edits to D1 are made by Julio with
`wrangler d1 execute` or a small script, which is fine for a data-model proof.

### Phase 2 — admin + CMS (M, overlaps Phase 1)
Inventory CRUD for all three kinds, one-tap Sold/Reserved from a phone (**this is
the operational bottleneck: the catalog is only as live as Dario's habit of
marking sales**), photo upload to R2, an events/undo view. Reuse the existing
admin UI and the pixel pipeline in `src/app/portal/photos/pipeline.ts`; background
removal via Workers AI (`@cf/briaai/RMBG-1.4`) needs an `AI` binding. Roles: Dario,
Daniel, Julio through Access.

### Phase 3 — jewelry + gemstones, indexed (M)
`/jewelry`, `/gemstones`, species/metal subpages, per-item pages for Available
pieces only (v13 decision 6), `Product` + `Offer` schema from `src/lib/schema.ts`,
bilingual copy, keyword mapping added to `scripts/_keywords.json` *before* the
copy is written (the weekly rank tracker then measures it). Local SEO: tie pages
to the existing `LocalBusiness` entity, store address/hours, and the Google
listing; no review markup. Exit: pages indexed (Search Console), ranks tracked.

### Phase 4 — self-serve dated catalog (M)
`/catalog` builder: pick kinds, brands, price band; get `/c/<token>`, a snapshot
page stamped "as of <date, time>" showing Available now, **New since** their last
view, and **Sold since** (struck through, no link). Shareable on WhatsApp. v1
print/PDF is the browser's print stylesheet, no PDF service. Contact capture is
optional and carries Ley 81 consent text. Open design points: is a catalog public
by link or gated by a WhatsApp number; do we show prices; how long does a token
live. `noindex` on `/c/*`.

### Phase 5 — quote → lead log (M)
"Request a quote" from a catalog or the compare tray → `quotes` + `quote_lines`
with the price **as quoted**, a validity window, and a `/q/<token>` page;
Turnstile on the form; a notification to Dario (WhatsApp deep link or email —
decision below); admin lead board: new → contacted → quoted → won/lost, with the
originating catalog and any Buril/Quilate code attached. Won deals mark items
Sold, which closes the loop the old `enquiries.sold` column was meant for. Never
auto-reserve on a request.

### Phase 6 — Buril + Quilate live, and the intelligence view (M–L)
Merge the branch behind the approval gate: nothing public until Daniel and Dario
approve each seed line. Move `market_readings` and notes into the admin CMS. Add
the **intelligence dashboard**: readings by material and tier, enquiries by
category, days-to-sell from `item_events`, and what people asked for that the shop
did not have (from catalog filters with zero results) — each aggregated, never
per-person. This is the "hybrid" part: the same tools that earn traffic and
WhatsApp leads also tell Dario what to source. Can ship before Phases 1–5 if
approvals are done, since it depends on D1 but not on the inventory.

## Order and dependencies

```
Phase 0 ─► 1 ─► 2 ─┬► 3 (SEO)
                   └► 4 (dated catalog) ─► 5 (quotes)
Phase 6 can start as soon as D1 exists and the copy is approved.
```

## Risks and open questions for Julio

1. ~~Decision 1~~ — settled 2026-11-13: D1 is the source of truth; public pages
   stay prerendered from an exported snapshot (see Decision 1).
2. **Lead notifications** — WhatsApp deep link, email (Cloudflare Email Service),
   or both? Dario lives in WhatsApp; email is the audit copy.
3. **Catalog access** — public link, or a WhatsApp number first? Gated gives
   leads, open gives shares.
4. **Prices on dated catalogs** — shown, or "ask"? A stale price on a shared page
   is a commitment; the as-of stamp and a quote-validity line mitigate it.
5. **Privacy** — Ley 81 de 2019 applies to the lead log. The Arqueo design keeps
   readings anonymous; a catalog or quote that captures a name or number is a
   different data class and needs its own consent text and an ARCO path
   (`/arco-rights` exists).
6. **Adapter** — the site builds with `@cloudflare/next-on-pages`. Whether to move
   to Workers/OpenNext is a separate decision; I would not bundle it with this.
7. **Cost** — D1, R2 and one cron Worker should sit inside free or near-free
   tiers at this volume; Queues and any browser-rendered PDF need a paid plan. I
   have not checked current pricing.
8. **Image weight** — there is still no resizing layer; catalog photos already
   average ~310 KB. R2 for new photos does not fix that; plan Cloudflare Images or
   a pre-upload resize in the admin.
