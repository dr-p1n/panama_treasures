# Panama Treasures — chat v20 kickoff: verify the staging preview, then roles and the first production release

Paste everything below the line as the first message of a new session. It assumes no memory of earlier chats.
You need this file, `docs/chatv19-kickoff.md`, `docs/chatv18-kickoff.md`, `docs/chatv17-kickoff.md`, `docs/chatv16-kickoff.md` and
`docs/chatv15-kickoff.md` (their **Rules** and **Lessons** are still binding), `docs/entrega-pago2.md` (what each payment delivers) and
`admin/README.md` (Environments, Campañas; it is current as of 2026-11-16). v19 built the campaign landing pages end to end and ran the first
staging publish. **Numbering note:** `docs/chatv21-kickoff.md` also exists; it came from another lineage (home-page copy work) and was not read in
v19. Read its first lines, say in one line whether it is related, and do not follow it unless it is.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am Julio (DATRUM); Dario is the client, Daniel the shop's other owner.
Repo `github.com/dr-p1n/panama_treasures`. I write in Spanish or English; answer in the language I used. Be terse.

## Read first, in this order
1. `docs/chatv19-kickoff.md`, then v18, v17, v16, v15 for **Rules** and **Lessons**.
2. `docs/entrega-pago2.md`, `admin/README.md`, then this file.
3. Memory notes: `delivery-milestones` (Pago 1 downpayment; Pago 2 is the first delivery), `portal-demo-surface` (a demo never relabels an unbuilt
   phase as built), `palette-admin-vs-client` (admin is black/silver/white/grey; gold is for client-facing UIs, so public pages are black and gold),
   `calibre-102-test-campaign` (a staging-only test campaign that must never reach `main`).

## Where the code is
- `origin/main` = `253c388` = **production, untouched all of v19**. A push to `main` redeploys the public site. Never push to `main`; never force-push; PRs go to `staging`.
- `origin/staging` = `3d68b07`: PR #11 merged (`aecc077`) + a **bot publish commit** (`3d68b07`, "publish D1 snapshot 2026-11-16T21:04Z", one file:
  `src/data/campaigns.json`, which now holds the test campaign **calibre-102**). **That commit must not reach `main`**: before any `staging -> main` PR, reset
  `staging` to `main` (or empty `campaigns.json`). Julio opens the `staging -> main` PR himself; it redeploys the public site.
- Worktree `.claude/worktrees/pt-admin-worker` (has its own `node_modules`). Its branch `feat/admin-ui-polish` is merged and finished: **start new work on a new
  branch cut from `origin/staging`**. Untracked on purpose: `admin/public/admin/rules.js` (the importer's rules; needs a drift test against
  `scripts/import-catalog-csv.py` before it is trusted). `docs/entrega-pago2.md` is now committed (Julio said yes).
- Gates (Node 22.18+; run before trusting): `npm run test:admin-worker` (149), `npm run test:content-roundtrip` (9), `npm run test:d1-roundtrip` (A-D),
  `npm run test:record-publish` (3), `npm run test:publish-workflow` (6), `npm run test:campaigns-export` (5), **`npm run test:campaign-page` (7, new)**.
  `npm run test:jsonld` needs a full `npm run build`: **99 pages with an empty `campaigns.json`, 100 with one campaign** (staging has one now).
  **`npm run pages:build` is the real Cloudflare gate**: run it with an empty and with a one-campaign `campaigns.json`. The build rewrites
  `public/.well-known/security.txt`, `public/catalog.json`, `public/llms.txt`: `git checkout --` them before committing. Never run `next build` and `next dev` on the same `.next`.

## What v19 built (all merged to `staging`, none of it in production)
- **Campañas screen**: registration-form settings (switch, e-mail / message toggles, ES/EN heading, button, thanks) and **Registros** (status new / contacted / closed
  with who and when, CSV for Excel with formulas neutralised and the download logged, ARCO delete). Owner and editor only; events never carry personal data.
  Friendly history lines for campaigns. Migration `0007_campaign_forms.sql`.
- **Image upload**: `PUT /admin/api/upload/campaigns/<id>` to R2 `pt-photos` as `campaigns/<slug>/<hash>.<ext>`; type by magic bytes (JPG/PNG/WebP/AVIF), 6 MB,
  content-addressed, an `image_uploaded` event. Admin CSP `img-src` now allows exactly `https://media.panamatreasures.com` (`test/security.test.mjs` pins it,
  `public/_headers` mirrors it). **Not yet tried against the real bucket**; the preview of an uploaded image is the first thing to check on a real upload.
  Unsaved uploads leave an unused object (no cleanup yet).
- **Public page `/campaigns/<slug>`** (black and gold, ES/EN) and **`POST /api/campaigns/register`** (edge route, `DB` binding). Phase upcoming/live/ended is computed in the
  browser. Before the start the campaign price is **not** shown ("from <date>" instead); a previous price appears only if the shop entered one. `CollectionPage` +
  `ItemList` of `Product`/`Offer` (`validFrom`/`priceValidUntil` only for a piece with a real campaign price; never `Review`). Sitemap entry only while not ended.
  Rules in `src/lib/campaign-logic.ts` (no imports, so `node --test` runs it): fixed Ley 81 consent text **v1** recorded per registration, honeypot, 20 new
  registrations per campaign per minute counted inside the insert, a repeat number is a quiet success, no IP stored. Cross-origin POST gets 403.
- **Empty `campaigns.json` breaks the Pages build** ("not configured to run with the Edge Runtime") unless something is prerendered; with no campaign the page prerenders
  a placeholder slug `__none__` (404, noindex, not in the sitemap). A test guards it. Never make the page `runtime = 'edge'`: it would lose its static HTML and per-route CSP hashes.
- `scripts/check-waf.sh` (read-only): a normal and a Log4Shell-style canary request per host. 2026-11-16: the edge WAF answered 403 to the canary on the apex, `www` (via redirect),
  `admin.`, `media.` and `pages.dev`. It proves a managed rule is active, not which ruleset or plan.

## Environments, as verified on 2026-11-16
- **Production** (Dario's account `33dbf148af67da679f786bb131f21914`): D1 `pt-inventory` `ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1` has migrations 0001 to 0006 (**not 0007**), 70 pieces,
  26 content records, 0 users, 0 campaigns. Worker `pt-admin` at `https://admin.panamatreasures.com`, active version `6df3ba28`: bindings `DB`, **`PHOTOS` -> `pt-photos` (verified
  on the active version)**, `ASSETS`, a leftover `AI` (the next deploy drops it); secrets `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `OWNER_EMAILS`, `GITHUB_DISPATCH_TOKEN` (permissions still untested
  until the first real Publicar). Pages project `panamatreasures-ecommerce` has the `DB` binding (Julio confirmed). The repo's `admin/wrangler.toml` still declares the production route and bucket.
- **Staging** (dev account `183b9a43d519556ac6cf31da8f58da77`): D1 `pt-inventory-staging` `58371380-aa62-42c1-b906-65d060d78ac4` has migrations 0001 to **0007** (applied and read back:
  7 migrations, 70 pieces, 26 records, 0 users), plus campaign `cmp-001` / `calibre-102` (ready, 6 pieces, no campaign prices, 17 history lines), 0 registrations.
  **Staging publish ran** (`gh workflow run publish-inventory.yml --ref staging`, run `43956251049`, 16 steps green): committed only to `staging`, never touched `main`, dispatched no production deploy.
  Repo variables `STAGING_CLOUDFLARE_ACCOUNT_ID`, `STAGING_D1_DATABASE_ID` and secret `STAGING_CLOUDFLARE_API_TOKEN` work. There is **no hosted staging admin Worker**.
  The dev Pages project **`panamatreasures`** builds a preview per push (the check "Cloudflare Pages" on a commit links to its deployment).
- **Calibre 102** = the Black Friday to Cyber Monday TEST campaign: Fri 2026-11-27 00:00 to Mon 2026-11-30 23:59 Panama time (= 95.98 h; Julio kept those dates although the name says 102).
  Test copy only ("not an offer"), no terms, no image, form on with e-mail. Real campaigns get their own slug and Dario's real dates, offer and terms.

## Not verified yet: start here
1. **The staging preview.** After the publish, the dev Pages project built a preview of `3d68b07`; at the time of writing `https://3d68b07.panamatreasures.pages.dev/campaigns/calibre-102`
   answered 404 (probably still building) and `https://staging.panamatreasures.pages.dev/...` answered 503. Open the deployment from the commit's "Cloudflare Pages" check, find the real
   URL, and verify the page. **Check whether the dev Pages project has a `DB` binding to `pt-inventory-staging`** (dashboard, Julio's step; I could not read it). Without it the form answers 503
   on staging ("unavailable"). Then submit one test registration on the preview and read it back from the staging D1 (`SELECT ... FROM campaign_registrations`), then delete it.
2. The WAF `rate limiting rule` I recommended on `POST /api/campaigns/register` (about 10 per minute per IP) is a dashboard step for Julio or Dario; the app's own cap is a second line.
3. The consent text v1 (`src/lib/campaign-logic.ts`) is my draft from the privacy policy's wording. It needs the shop's read-through before the first production publish.
4. Dario's call: show the campaign price before the start as a teaser (today it is hidden until the start).

## Julio's decisions (still binding; the first ones are from 2026-11-16)
- First delivery (Pago 2): admin panel; CMS + export + catalog creation; book an appointment + quote; YouTube panel; Mother's Day landing page (Panama celebrates Dec 8; Black Friday is Fri
  Nov 27 with Cyber Monday Mon Nov 30; "Black Friday to Cyber Monday" is the campaign). Pago 3: jewelry inventory + catalog, watches inventory + catalog, catalog photos (all waiting).
- **Roles**: Propietario = Dario, Daniel, Julio (create and remove users). Administrador (Daniel's mother) = edits everything. Ventas = the rest of the staff, **"on shift" = access limited by schedule**
  (per-user days and hours in Panama time, enforced in the Worker; needs a migration and a Usuarios field; ask for a default). Internal keys stay `owner`/`editor`/`sales`; only labels change.
  **Deactivate, never delete** a user (`admin_users.active`). **Access admits staff by editing the "Propietarios" policy by hand (option a)**; the shop has high staff turnover, so deactivating a
  person must be quick and obvious (and the Usuarios tab should say "also remove them in Access"). A Usuarios tab (owner only) has to be built. Emails and roles: Julio brings them **Tuesday**.
- Bulk edit and "Vaciar catálogo": multi-select, bulk status/price/box/papers with a preview and one guarded batch plus "Deshacer todo"; owner and editor, not sales. "Vaciar" offers three modes
  (hide from the site = needs a migration for an "oculta" state, mark all Sold, hard delete with tombstones), typed confirmation, automatic CSV first, an event per piece. The publish pipeline
  refuses an empty catalog; keep that guard and add a separate explicit override. Test only on a placeholder set in local/test DBs.
- UI shows what changes on the site: a "Dónde se ve" line under each field (one field-to-page map with a test), before/after against `meta.published_state`, a list of what Publicar will change.
  A look-alike preview comes last.
- Appointments: at the VIP room, date and time options, max 2 at once, shop hours (Mon-Fri 10:00-17:00, Sat 10:00-15:00 from `src/app/layout.tsx`; Julio has not yet confirmed they are current). Two types:
  see a piece in person, or sell a piece. The client requests, the shop confirms by WhatsApp and has the last word; a slot's capacity counts only confirmed appointments, checked in the same write as
  the confirmation. Slots read live from D1. The tab "Consultas y VIP group" becomes the board. Quote v1: the shop records price quoted + validity; no client `/q/<token>` page.
- Catalog: public, self-serve, prices shown, `noindex`; the client chooses printable page or downloadable file; the file carries the date of the last publish. Print stylesheet, a browser-generated PDF
  (free), CSV, a comparison sheet from `/compare`. Cloudflare's paid rendering only if the PDF design is not enough; Dario's card is entered by him or Julio, never by an assistant.
- **A hosted staging admin Worker: build it** ("we are building our first revops architecture from scratch"). It needs Cloudflare Access on the dev account (Julio's dashboard step); you prepare the
  `wrangler` config, the secrets list and the steps. Until it exists, staging admin work is local (see the workaround in Lessons).
- YouTube: the listing method (API key, Takeout or `yt-dlp`) and link-out vs embeds (`youtube-nocookie.com` in the public CSP is a deliberate decision) are **TBD**.

## Waiting on Julio / Dario (Julio said: Tuesday)
Emails and roles of Dario, Daniel, Julio, Daniel's mother and the staff; Black Friday and Mother's Day details (dates, hours, the offer, whether a previous price is shown (only a real one),
hero image, terms text); the YouTube channel (URL or handle, who owns it, all videos or a selection); the watches Excel and a jewelry source (Pago 3); confirm the shop hours. Never invent a
discount, a "was" price or a term.

## Order I propose for this chat
1. Verify the staging preview and the form against the staging D1 (above). Fix what it shows.
2. Roles and the Usuarios tab (on-shift schedule, deactivate, labels), with the Access steps written for Julio.
3. The first production release, in this order, each step waiting for Julio's OK: reset `staging` to `main` and re-apply what must stay; Julio opens `staging -> main`; migration `0007` on the production D1
   (`wrangler d1 migrations list` first, scratchpad config, `CI=1`); deploy `pt-admin` from the merged `main` (drops the `AI` binding); the first real Publicar (it also empties 5 stale Sold entries in
   `scripts/_status-overrides.json`); then the real Black Friday campaign with Dario's data, staging first.
4. Hosted staging admin Worker, then "Dónde se ve" labels, bulk edit, "Vaciar catálogo".
5. Appointments and quotes, then the catalog and its export, then the YouTube panel.
6. Phone-polish leftovers: one ES/EN pair editor (duplicated in `content.js` and `campaigns.js`), a Spanish read-through of empty states and errors, Contenido create/delete and structure fields, the
   guard's single global flag is coarse when several inventory panels are open, cleanup of unsaved uploads.

## New lessons from v19
- **A dynamic route with nothing to prerender fails the Cloudflare Pages build** even though `next build` passes. Always run `npm run pages:build` for the empty and the populated case.
- **Staging admin against the remote staging D1 does not run locally**: `wrangler dev` with `remote = true` failed ("Could not create remote preview session" on the dev account). Workaround that worked:
  `wrangler d1 export DB --remote --output x.sql` (scratchpad config), load it with `d1 execute DB --local --persist-to <dir> --file x.sql`, run `wrangler dev --persist-to <dir> --var DEV_ADMIN_EMAIL:dev@localhost`,
  create the data through the real admin API, generate INSERTs for only the new rows (a small node:sqlite script; omit autoincrement ids) and apply them with `d1 execute --remote --file`. Read the counts back.
- **`wrangler pages dev .vercel/output/static --d1 DB=<database_id> --persist-to <dir>`** runs the real built site, the edge route and the `_headers` CSP against a local D1 copy.
- A scratchpad wrangler config with an absolute `migrations_dir` and `account_id` pins a migration to one environment; `d1 migrations list` first, then `CI=1 ... apply`. The scratchpad path is session-specific.
- `scripts/export-campaigns-from-d1.mjs --sqlite <file>` exports from a local copy (the real run needs an API token that only CI holds).
- Node strips TypeScript types, so a `src/lib/*.ts` file with no imports can be tested with `node --test` (no path aliases).
- `Response.text()` drops a BOM; test it with `arrayBuffer()`. A regex like `[^:]+` trips over `{ a: b }`.
- The browser pane caches modules and often shows a stale or mid-fade frame: fetch with `{cache:'reload'}` then reload, and read the DOM before trusting a screenshot.
- A request with a `${jndi:...}` header is a safe WAF canary (`scripts/check-waf.sh`); `curl -L` is needed for hosts that only redirect.
- `gh run watch <id> --exit-status` in one call is enough to wait for a run you dispatched; do not poll PR checks (the app monitors them).
- zsh: `echo ---` and `echo =====` need quoting; quote globs. macOS `sed -i` needs `''`.
- Earlier lessons still apply (304 passthrough, `replaceChildren(null)`, `hourCycle: 'h23'`, `es` not `es-PA`, sentence-scoped lint, null-prototype rows, `--local-upstream localhost`, `X-Dev-Email` must name an
  `admin_users` row, the workerd mismatch, the session scratchpad may need `mkdir -p`).

## Rules for assistants (unchanged)
Open PRs against `staging`, never `main`; say which environment every command touches (production `33dbf148…`, dev `183b9a43…`); never run `wrangler deploy` for a production resource from a feature branch
without Julio's word; production deploys, migrations on the real D1 and DNS changes each wait for his OK; never print or ask for a secret in chat; never enter card or payment details; no `Review` or
`AggregateRating` markup; no invented credentials, prices, certifications or terms; every admin screen in Spanish, silver palette, no `unsafe-inline` for scripts, warnings never block, writes need
`X-Requested-With: admin`, saves are guarded by `updated_at` (409 on a stale screen), every change writes an event row; a registration is personal data (no name, number or e-mail in an event, a log or a
URL; no IP stored); `src/data/{faqs,about,precious-metals,articles}.ts` are not hand-edited after the first publish; you do not change WAF or other security settings, you give Julio the exact steps.

## Start now
1. Read the files above, `git log origin/staging -5`, check `git status`, create a branch from `origin/staging`, and re-run the seven gates.
2. Reply with: the gate results; what you found about the staging preview (step 1 above); then the grouped questions (what is waiting on Julio / Dario, the two decisions in "Not verified yet",
   and anything the preview shows). No pushes, no deploys, no migrations on the real D1 until he confirms.
