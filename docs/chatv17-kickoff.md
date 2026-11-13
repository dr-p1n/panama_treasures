# Panama Treasures — chat v17 kickoff: YouTube, jewelry + watch inventory, exportable catalog, client CRM

Paste everything below the line as the first message of a new session. It assumes
no memory of earlier chats. You need this file, `docs/chatv16-kickoff.md` and
`docs/chatv15-kickoff.md` (their **Rules** and **Lessons** are still binding),
`docs/gameplan-cloudflare-apps.md` (Phases 3, 4, 5) and the `admin/README.md`.
**v16 did not finish the Cloudflare go-live.** It built four shareable demos and
reshaped the admin; nothing of `pt-admin` runs against Dario's Cloudflare yet.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am
Julio (DATRUM); Dario is the client. Repo `github.com/dr-p1n/panama_treasures`.
I write in Spanish or English; answer in the language I used. Be terse.

## Read first, in this order
1. `docs/chatv16-kickoff.md` and `docs/chatv15-kickoff.md` — plan, Verite comparison, **Rules**, **Lessons**.
2. `docs/gameplan-cloudflare-apps.md` — Decision 1 (D1 is the source of truth, the public site stays prerendered from a snapshot exported from D1), Phase 3 (jewelry + gemstones, indexed), Phase 4 (self-serve dated catalog), Phase 5 (quote → lead log).
3. `admin/README.md`, then this file.
4. Memory notes: `portal-demo-surface` (a demo never relabels an unbuilt phase as built) and `palette-admin-vs-client` (admin is black/silver/white/grey; **gold is for client-facing UIs**).

## Where the code is
Branch **`feat/pt-admin-worker`**, worktree `.claude/worktrees/pt-admin-worker`
(own `npm install` needed). **Pushed to `origin/feat/pt-admin-worker`; PR #10 targets `staging`, not `main`**
(`https://github.com/dr-p1n/panama_treasures/pull/10`). The branch no longer tracks `origin/main`.
It carries 13 commits; the last two are this kickoff (`d0db3f2`) and the workflow fix (`5b8595f`). In order: `f8c60ee` Step 1 skeleton · `1d1ffd6` Step 2 inventory ·
`d7e11f0` prettier-normalise two data files · `27c2159` content pipeline + copy lint ·
`7c0304c` Contenido editor · `4f206f3` v16 kickoff · `8c036e1` static admin demo ·
`292f94d` silver palette, Catálogo tab, inventory number · `2f08b89` four demo sites ·
`27ff509` Usuarios tab dropped, Consultas renamed · `099844e` graphic Quilate/Buril · `d0db3f2` this kickoff · `5b8595f` publish workflow follows its branch.
**Push to `main` = production deploy. Never push to `main` from this work; never force-push.** See "Environments and branches" below.

Gates (re-run before trusting): `npm run test:admin-worker` (109 at the end of v16),
`npm run test:content-roundtrip` (9), `npm run test:d1-roundtrip` (A–D),
`npm run test:record-publish`, `npm run test:publish-workflow` (6). Node 22.18+.

## What v16 changed (all local, none of it on a real Cloudflare service except the demos)
- **Admin tabs** (`admin/public/admin/admin.js`, `admin/src/lib/roles.js`): Inventario, Contenido, **Catálogo** (internal key `photos`, "en construcción" in the real panel), **Consultas y VIP group** (internal key `leads`, "en construcción"). **The Usuarios tab is gone**: people are added in `admin_users` or `OWNER_EMAILS`. Owner sees all four, editor three (no leads), sales two (Inventario + leads).
- **Our own inventory number** = the piece `id`, shown as **N.º PT-001** in Inventario and Catálogo and searchable. Migration comment: watches `pt-NNN`, later jewelry `pj-…`, gems `pg-…`. **There is no "add a piece" flow yet**, so nothing assigns the next number. Build it here.
- **Palette**: admin CSS token `--accent` is silver (`#c4c8ce`); `--gold` no longer exists in admin. Client-facing demos keep black and gold.
- **Static demos** (not the real Worker): `admin/demo/` (real admin UI over an in-browser fake API; `node admin/demo/build.mjs`) and `demos/` (`node demos/build.mjs --arqueo <dir>`). Output is git-ignored. The admin demo's Catálogo tab runs the real pixel steps (EXIF-upright, alpha-sharpen, trim, from `src/app/portal/photos/pipeline.ts`) in the browser; background removal and saving are labelled as needing Cloudflare (R2 + Workers AI).
- **Four demo Workers on the dev account** (assets only, no code, no secrets, `noindex`, strict script CSP): `https://pt-quilate.panamatreasurestech.workers.dev`, `pt-buril.…`, `pt-admin-demo.…`, `pt-clientes.…` (a simulated invite-only VIP portal, demo code `INVITACION`, black and gold). Deploy: `npx wrangler@4.69.0 deploy -c demos/wrangler.<name>.toml` (the dev `account_id` is pinned in each file). Quilate and Buril now evaluate live with real engines and graphics (arc gauge, donut, karat scale, radar, score track) and a teaching section. **Their rubric text is still a draft nobody has approved** (`SEED_REVIEW.md`, Daniel and Dario); every page says so.
- A private claude.ai artifact of the admin demo exists (`https://claude.ai/artifact/59HPqrVyJzaGVe7peeZ4CE`, version 5). Julio shares it from the Share menu.

## Environments and branches (decided in v16; I want more DevOps hygiene, do not test on `main`)
- **`main` = production.** `deploy.yml` fires on every push to `main` (it ignores only `admin/**`, so a change to `docs/`, `demos/` or anything else redeploys the public site) and builds to the production Pages project in Dario's account.
- **`staging` = testing/integration.** Created on 2026-11-13 from `main` (same commit, `253c388`). Everything lands here first, and promotion to `main` is a PR `staging → main` that I merge. **`feat/*` branches start from `staging`** and PR into it.
- **This private repo cannot protect `main` in GitHub** (the API answers "Upgrade to GitHub Pro or make this repository public"). I chose to keep it by discipline: no assistant or script pushes to `main` without my explicit word, and a branch never tracks `origin/main` (do `git branch --unset-upstream` on any new one). If I later say production deploys should be manual-only, change `deploy.yml` to `workflow_dispatch`.
- **Fixed on this branch (PR #10), not yet on `main`:** `publish-inventory.yml` used to be hardcoded to production (checkout `main`, `git push origin HEAD:main`, `gh workflow run deploy.yml --ref main`, the production account). It now follows `github.ref_name`: a guard step runs first (only `main` and `staging`; staging needs `STAGING_CLOUDFLARE_ACCOUNT_ID`, `STAGING_D1_DATABASE_ID`, the secret `STAGING_CLOUDFLARE_API_TOKEN`, and refuses the production account), the production deploy is dispatched only when the branch is `main`, and account/token/database are chosen per branch. `npm run test:publish-workflow` (6 checks, also in `admin-tests.yml`) fails on any change that would let a staging run push to `main` or dispatch the production deploy. **It has never run on GitHub Actions**; the guard logic was only simulated locally. The staging admin Worker must set `GITHUB_REF=staging`. Until PR #10 reaches `main` through `staging`, production still runs the old workflow.
- **Cloudflare mapping:** production = Dario's account `33dbf148…` (Pages project, the real `pt-admin` at `admin.panamatreasures.com`, the production D1). Testing = the dev account `183b9a43…` (demo Workers on workers.dev, a separate D1 and, once it exists, R2). Use **separate D1 databases and separate tokens per environment**; a staging token must not be able to touch production. Do not reuse the stray empty D1 `ff4c49fc-…` without telling me.
- **Other workflows to keep in mind:** `admin-tests.yml` runs on pushes to `main` and `staging` and on any PR touching `admin/**`, `migrations/**`, `scripts/*content*`, `src/data/**`, `publish-inventory.yml`. `regenerate-catalog.yml` runs on the old `catalog-staging` branch (the legacy admin's staging flow, to be retired with it). Scheduled jobs (`google-reviews`, `rank-tracker`) and `publish-inventory` run from `main`.
- **Rules for assistants:** open PRs against `staging`, never `main`; say which environment every command touches; never run `wrangler deploy` of a production resource from a feature branch.

## Cloudflare, as verified (do not re-derive; re-check before relying on it)
| Account | ID | What is there |
|---|---|---|
| **Production** (Dario) | `33dbf148af67da679f786bb131f21914` | the `panamatreasures.com` zone, Pages project `panamatreasures-ecommerce`; a D1 **`pt_admin`** `5087bc63-21f0-4975-83fb-efd0f8bf64d0`, **0 tables**; **R2 not enabled** (error 10042) |
| **Dev** (`panamatreasurestech@gmail.com`) | `183b9a43d519556ac6cf31da8f58da77` | the four demo Workers; an empty D1 `pt_admin` `ff4c49fc-…` (a mistake from v16, delete only if I say so); a D1 `panama-treasures-enquiries` `4564ff83-…` (not inspected); R2 not enabled |
- Julio's wrangler OAuth login (`panamatreasurestech@gmail.com`) sees **both** accounts. Scope every command with `CLOUDFLARE_ACCOUNT_ID` or an `account_id` in the toml. Never deploy the real `pt-admin` to the dev account.
- `database_id` is still `REPLACE_WITH_DATABASE_ID` in `admin/wrangler.toml` and `wrangler.d1.toml`. Decide with me: use the existing `pt_admin` (change the name in the configs and workflow) or create `pt-inventory`.
- **Blocked on a card (Dario's): Zero Trust and R2.** Do not wait for them. Everything below that does not need R2 or Access can be built and tested locally.
- Still on me: the watches Excel (the October 19 catalog was built from the PDF), `GITHUB_DISPATCH_TOKEN`, `CLOUDFLARE_API_TOKEN` (D1) + repo variable `D1_DATABASE_ID`, binding `DB` to the Pages project, and `media.panamatreasures.com` on `pt-photos`.

## The task, in order (build order is mine to confirm; one step at a time, stop and summarise after each)

### 0. Environments first, then go-live as far as the card allows
Start with the DevOps hygiene above: confirm PR #10 is the base of `staging`, check that CI runs on PR #10 (`admin-tests.yml`, now also on `staging`), set the `STAGING_*` variables and secret once a dev-account D1 and token exist, do one real staging run of `publish-inventory.yml` with `--ref staging` and confirm it commits only to `staging`, and write down in `admin/README.md` which environment is which (branch, Cloudflare account, D1, hostname). Then:
Keep the go-live order from v16 for the **production** account (D1 → Access app → deploy → secrets → custom domain → migrations 0001–0005 → seeds → publish once and check it commits nothing). Tell me which steps the card unblocks and do the rest. If I say the card is in, walk me through R2 enable, `pt-photos`, the Zero Trust team name and the Access app, one item at a time, and verify each against the real service. Anything you did not run against it, say so.

### 1. YouTube: connect the channel, host nothing
I will **not upload anything yet**. Goal: link the YouTube channel to the project and to a CMS tab, so the site can carry real hyperlinks to videos (and structured data) to help indexing, without hosting video.
- A CMS tab (name it in Spanish, silver admin palette) holding **records of videos that already exist on YouTube**: video id or URL, title and description ES/EN, the piece(s) or page it belongs to, date, tags. Stored in D1, exported by the publish job like the other content (`content_records` or a dedicated table; justify the choice).
- Public side: a link or click-to-load facade, not an eager iframe. **Mozilla Observatory stays A+**; the public CSP is per-route hashes from `scripts/inject-csp.mjs`, so any `frame-src` is a deliberate decision. Add `VideoObject` JSON-LD (name, description, thumbnailUrl, uploadDate, embedUrl/contentUrl) and a video sitemap, keep `npm run test:jsonld` at "pages with JSON-LD: 99" plus whatever pages you add, and add the channel to `sameAs` next to Instagram (`src/app/layout.tsx`). **Never `Review` or `AggregateRating` markup.** Do not promise indexing; structured data makes a video eligible, nothing more.
- "Connect the channel": prefer what needs no secret (the oEmbed endpoint gives title, thumbnail and author from a URL). The YouTube Data API v3 (read-only, an API key, a secret) is an option only if I want automatic sync. Ask me for: the channel URL or handle, who owns it (Dario's Google account?), which pages get videos (product pages, articles, home), and API key or no key.
- Until I say otherwise the tab ships empty and the public site renders nothing for it.

### 2. Inventory pipeline: jewelry and watches into the CMS
- Watches already live in D1 (`items` kind `watch` + `watch_specs`); jewelry and gemstones do not. Add jewelry and gem spec tables with their own migrations (`pj-…`, `pg-…` ids, sequential, never reused), fields informed by Quilate (material, hallmark/fineness, weight, condition, certificate, treatment, origin) and Buril (craft, exclusivity). Do not invent attributes: put a proposed field list in front of me first. `/portal` has a *placeholder* Jewelry tab with invented sample rows; keep it out of the sitemap, schema and exports.
- **An "Agregar pieza" flow** that assigns the next inventory number and writes `items`, the spec row and an `item_events` row in one guarded batch, with the same copy lint and warnings as edits.
- An import path like the watches one (CSV/Excel → D1, idempotent `INSERT OR IGNORE`), an export back to CSV, and a **byte-identical round-trip gate** like `test:d1-roundtrip`. Ask me for the watches Excel and a jewelry source.
- Public side follows Phase 3 of the gameplan (jewelry + gemstones, indexed): schema layer, `llms.txt`, `catalog.json`, sitemap. Show a piece only when its photo and price rules pass; certificate, origin and treatment render only when Dario has entered them.

### 2b. Update the digital catalog from the Excel inventory
The shop keeps its stock in an **Excel**; the digital catalog must follow it without anyone editing `watches.ts` by hand. Today the route is `CSV → scripts/import-catalog-csv.py → src/data/watches.ts/json`, and D1 reaches the site through `publish-inventory.yml` (`seed-d1-from-watches.py`, `export-d1-to-csv.py`, byte-identical gate `test:d1-roundtrip`). The columns of the last sheets are `Marca, Referencia, Modelo, Size (MM), Movement, Caja, Papeles, Precio` (the importer also takes optional `Id` and `Slug`). **Ask me for the real, current Excel**: the only `CATALOGO RELOJES.xlsx` found so far has just Marca/Referencia/Modelo, and the October 19 catalog was built from the PDF.
- Build **Excel → D1 in the admin**: upload the `.xlsx`, get a **dry run first** (new pieces, price changes, status changes, pieces missing from the sheet, rows the importer would drop and why), then apply in one guarded batch with `item_events` for every change, then Publicar. Matching must be by the piece's inventory number or a stable key, **never by row position** (the first importer assigned ids by CSV row, which is why ids are now passed explicitly). A piece missing from the sheet is a decision for me (mark Sold, hide, or leave), not a silent delete; ids and slugs are never reused and a removed piece keeps a tombstone redirect.
- Reading `.xlsx` without a new runtime dependency in the Worker may not be possible (a zip + XML parse). Propose: parse in the browser, or in a build/CI script, and say which you chose and why. CSV stays supported.
- **Photos are the gate**: a new row has no photo, so it will not be on the site (the admin already shows "sin foto"). Say clearly which pieces the update leaves off the site and why, and route them to the Catálogo photo flow.
- Keep the importer's rules in one place (price $50–$50,000, excluded brands, a model required) and a test that fails if the Excel path and the existing importer drift.

### 3. The exportable catalog, automated
Phase 4 of the gameplan (self-serve dated catalog) is the base: a `/c/<token>` snapshot stamped "as of <date, time>", Available now / New since / Sold since, shareable on WhatsApp, `noindex`, print stylesheet for PDF (no PDF service in v1). Add the **automation**: generate catalog exports (CSV/Excel/JSON, and the printable page) from D1 on a schedule or on each publish, so nobody builds them by hand, and keep them consistent with the public snapshot. Open points for me: public by link or gated by a WhatsApp number, show prices or not, how long a token lives. Contact capture is optional and carries Ley 81 consent text.

### 4. Client CRM, with rules for people who have already bought
The tab is **Consultas y VIP group** (leads board for owner and sales). Build it on Phase 5 (quote → lead log: new → contacted → quoted → won/lost, price as quoted, validity window, `/q/<token>`) and add:
- **Clients and purchases**: a client record, the purchases linked to the pieces that were sold (a won deal marks the item Sold), a history per client, contact preferences, and Ley 81 consent (there is an ARCO rights page already; reuse its wording, do not invent legal text).
- **Rules for returning clients** (the "VIP group"). **I will give you the rules; Dario owns them. Do not invent thresholds, benefits or discounts.** Ask: what makes a client VIP (one purchase? a spend threshold?), what they unlock (a private selection before publication, the invite-only portal, early access), how long it lasts, who can change it. Model the rules as data (a rubric-like table) with tests, the way Quilate and Buril do.
- The invite-only client portal demo (`pt-clientes`) is a simulation. Do not describe it as built. The real one needs invitations that are actually verified (tokens or Access), and that is a separate decision.

## New lessons from v16
- **Check a pasted id before using it.** A bare UUID went into two config files before anyone asked which account or name it belonged to; it was the wrong database. Verify name and account with a read-only call first.
- A pasted login/identity can differ from the one the account expects. `wrangler whoami` lists every account the OAuth token can see; pin `account_id` in every demo config.
- Run `wrangler login` as its own background command. Wrapping it in a longer shell line left it unlaunched.
- `demos/build.mjs` deletes `demos/dist` first, which kills any static server pointing at it; restart the server after every rebuild. A local static server does not apply `_headers`, so test the CSP on the deployed Worker.
- `preview_start` with a launch config runs the main checkout's `next dev` (the workerd mismatch). Serve static output with `python3 -m http.server` in the background and open it with `preview_start {url}`.
- The Quilate/Buril source lives in the worktree `.claude/worktrees/panama-treasures-v11-442d2d` on branch `claude/quilate-mvp-panama-97f601`, **with uncommitted work from another session** (pages, API handlers, components). Do not edit it. v16 built the demos from a scratch snapshot that no longer exists after the session: pass the real path to `--arqueo` (needs `src/lib/arqueo`, `migrations`, `db`, `scripts/build-seed.mjs`).
- SVG built with `createElementNS` and attributes works under a strict script CSP; inline `style` attributes need `style-src 'unsafe-inline'`, which the demos allow only for styles.
- Earlier lessons from v15 still apply (304 passthrough, `replaceChildren(null)`, `hourCycle: 'h23'`, sentence-scoped lint, null-prototype rows, quoted zsh globs).

## Still open (not for this session unless I say)
Everything under "Still open" in v15 and v16, plus: v16 task **B** (a short Spanish list of decisions for Dario: the About "Garantizamos la calidad / We guarantee the quality…", "Garantía de satisfacción", the FAQ about sourcing a piece not in stock, sales role access to specs and Publicar, the Bvlgari diagono and Cartier santos sharing reference 1170902) was **never produced**; v16 task **C** (real photo upload to R2 by raw body with magic-byte type detection, `media.panamatreasures.com`, `AI` binding for `@cf/briaai/RMBG-1.4`) and the old Next `/admin` retirement, the `docs/hosted-admin-setup.md` rewrite and the `/portal` overview update are **not done**. A Sold piece's URL still 404s. `src/data/{faqs,about,precious-metals,articles}.ts` must not be hand-edited after the first publish.

## Start now
1. Read the files above, `git log feat/pt-admin-worker -14`, and re-run the four gates.
2. Reply with: the gate results; what you propose to build first given the card is still pending; the questions you need answered for steps 1–4 (YouTube channel and key, the current watches Excel and the jewelry source, what to do with pieces missing from a sheet, the catalog's access and price decisions, the returning-client rules), grouped so I can answer in one message. No pushes, no deploys, no code until I confirm the order.
