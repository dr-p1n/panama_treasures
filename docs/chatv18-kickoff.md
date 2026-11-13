# Panama Treasures — chat v18 kickoff: the admin UI and its edits, then Black Friday's public page

Paste everything below the line as the first message of a new session. It assumes no memory of earlier chats.
You need this file, `docs/chatv17-kickoff.md`, `docs/chatv16-kickoff.md` and `docs/chatv15-kickoff.md` (their **Rules** and
**Lessons** are still binding), `docs/gameplan-cloudflare-apps.md` and `admin/README.md` (its **Environments** table is the
current map of what runs where). **v17 took `pt-admin` live on production** and built the data, API, export and tab for
seasonal campaign pages. The first production publish has still never run.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am Julio (DATRUM); Dario is the client.
Repo `github.com/dr-p1n/panama_treasures`. I write in Spanish or English; answer in the language I used. Be terse.

## Read first, in this order
1. `docs/chatv17-kickoff.md`, then v16 and v15 for **Rules** and **Lessons**.
2. `admin/README.md` (Environments, Inventory and publishing, Campañas, Content), then this file.
3. Memory notes: `portal-demo-surface` (a demo never relabels an unbuilt phase as built) and `palette-admin-vs-client`
   (admin is black/silver/white/grey; **gold is for client-facing UIs**, so the public campaign page is black and gold).

## Where the code is
Branch **`feat/pt-admin-worker`**, worktree `.claude/worktrees/pt-admin-worker` (has its own `node_modules`).
Pushed to `origin/feat/pt-admin-worker`; **PR #10 targets `staging`, not `main`**
(`https://github.com/dr-p1n/panama_treasures/pull/10`); at the time of writing `origin/staging` and `origin/main` are both
`253c388`, and CI on the last push was still running (check it). **Push to `main` = production deploy. Never push to `main`
from this work; never force-push.** Since v17: `1563dd0` production `database_id` + route · `dbb1092` issuer logging, R2 binding,
environments table · `61c7e53` Campañas (migration 0006, API, export, tab) · this kickoff.
Uncommitted and untested on purpose: `admin/public/admin/rules.js` (the importer's price/brand/size/slug rules in one place, the
start of the Excel import; it needs a drift test against `scripts/import-catalog-csv.py` before it is trusted).

Gates (re-run before trusting; Node 22.18+): `npm run test:admin-worker` (129), `npm run test:content-roundtrip` (9),
`npm run test:d1-roundtrip` (A–D), `npm run test:record-publish` (3), `npm run test:publish-workflow` (6),
`npm run test:campaigns-export` (4). `npm run test:jsonld` needs a full `npm run build`; expect "pages with JSON-LD: 99" plus any page added.

## Production, as verified on 2026-11-13 (account `33dbf148af67da679f786bb131f21914`; scope every command with `CLOUDFLARE_ACCOUNT_ID`)
- **D1 `pt-inventory` `ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1`**: migrations 0001 to 0005 applied (**not 0006**), seeded with 70 pieces
  (`pt-001`..`pt-070`, all Available), 26 content records, 0 admin users. The empty `pt_admin` `5087bc63…` is unused; do not delete it.
- **`pt-admin` Worker** at `https://admin.panamatreasures.com` (`workers_dev = false`): secrets `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`,
  `OWNER_EMAILS` set by `wrangler secret put`. Version `5d9149c8` carries an `[ai]` binding that the repo config no longer has
  (the next deploy drops it; an `[ai]` binding is remote-only and breaks offline `wrangler dev`). `PHOTOS` → R2 `pt-photos` is declared.
- **Access**: team domain **`panamatreasures-staff.cloudflareaccess.com`** (team name "Panama Treasures - staff portal"; it was
  `dry-band-4216` for a few minutes and that host now 404s), app `admin`, policy "Propietarios", login method Cloudflare (One-time PIN
  is Dario's usual way and works as a second method). A real owner sign-in from a phone and from desktop shows the Spanish shell
  and all 70 pieces. A session created before the rename fails with `access_denied:iss`; a fresh login fixes it.
- **R2 `pt-photos`** with `media.panamatreasures.com` connected (minimum TLS now 1.2). **WAF**: canary requests carrying a
  Log4Shell/Shellshock-style header get a 403 at the edge on the apex, `admin.`, `media.` and `pages.dev`, while the same request
  without the payload passes; the plan and ruleset are not confirmed (no permission to read them). A repeatable `scripts/check-waf.sh` is not written.
- **Not verified on production**: saving an edit and its history, Contenido on real data, an editor or sales login, Dario's login,
  Publicar (no `GITHUB_DISPATCH_TOKEN`), any `publish-inventory.yml` run on GitHub, the Pages `DB` binding (Julio says it is set for
  Production; the enquiries log only starts after the next Pages deployment). Zero Trust shows "Active Tunnels: 2" that nobody here created.
- **Staging**: a branch only. No staging D1, token or `STAGING_*` values; no staging publish run. `main` still has the *old*
  `publish-inventory.yml`, so a production publish waits for PR #10 → `staging` → Julio's PR `staging → main`, which also redeploys
  the public site (`deploy.yml` ignores only `admin/**`).
- **Still on Julio**: `GITHUB_DISPATCH_TOKEN` (fine-grained PAT, Actions read & write; he sets it with `wrangler secret put` so you never see it),
  a D1-capable `CLOUDFLARE_API_TOKEN` (the repo variable `D1_DATABASE_ID` is already set to the production id), the Pages `DB` binding check,
  the staging D1 and token, the watches Excel and a jewelry source, the Dario decisions below.

## Order decided in v17 (Julio's call): 4, 5, 2 with 2b, 1, then 3
1. **Black Friday campaign pages (4)** — Friday **2026-11-27** (Thanksgiving is Thu 11-26; Cyber Monday is Mon 11-30). Built: migration
   `0006_campaigns.sql` (`campaigns`, `campaign_items`, `campaign_events`; ids `cmp-NNN` never reused, slugs immutable), `admin/src/lib/campaigns.js`
   (validation, warnings, phase, export shape), the API (`/admin/api/campaigns`, `/<id>`, `/<id>/items`; owner and editor), `scripts/export-campaigns-from-d1.mjs`
   → `src/data/campaigns.json` (ready only; `[[CONFIRM]]` held back; a failed query writes nothing), the Campañas tab, all tested; the whole flow was driven in
   the browser against a local Worker. **Not built (4c): the public page `/campaigns/<slug>`** (prerendered from `campaigns.json`; black and gold; hero, intro, a grid of
   the pieces from `watches` with the campaign price and an optional previous price, terms, WhatsApp button; phase upcoming/live/ended computed in the browser from the dates,
   so the page needs no second publish; `Offer` schema with `priceValidUntil`, never `Review` markup; sitemap entry only while not ended; per-route CSP hashes via `scripts/inject-csp.mjs`;
   a page-count bump in `test:jsonld`). Apply `0006` to a D1 before the first publish (the new export step fails without the table).
   **Never invent a discount, a "was" price or a term.** Dario owns all of them.
2. **YouTube catalog (5)** — create the archive catalog but **do not commit it**. It goes on the existing `/resources` page (tabs are
   educational, events, market, news from `src/data/articles.ts`; keep the articles, add a videos tab driven by its own module). Public `frame-src` is Google only,
   so a click-to-load link needs no CSP change and a real embed needs `youtube-nocookie.com` as a deliberate decision. `VideoObject` JSON-LD, a video sitemap,
   the channel in `sameAs` next to Instagram (`src/app/layout.tsx`), no host-your-own video. Needs the channel and how to list the archive (see questions).
3. **Jewelry + gemstones and the Excel import (2, 2b)** — unchanged from v17: a proposed field list for `jewelry_specs` / `gem_specs` in front of Julio before any
   migration (ids `pj-…`, `pg-…`), "Agregar pieza" that assigns the next number and writes `items` + spec + `item_events` in one guarded batch, Excel → D1 with a dry run
   (parse in the browser, plan and apply in the Worker, match by inventory number or a stable key, never by row position, missing pieces reported not deleted, photos are the
   gate), a byte-identical round-trip gate. `rules.js` above is the start. Pieces missing from a sheet: default is leave and report, with a per-piece "mark Sold".
4. **Exportable dated catalog (1)** and 5. **client CRM (3)** — unchanged from v17 (Phases 4 and 5 of the gameplan); they depend on Julio's answers below.

## This chat's focus: the admin UI and its edits
Julio wants to go deeper on the admin UI and on how edits work, before more tabs. Start by looking, then propose, then change one thing at a time:
- **Run it and use it on a phone width and on desktop.** Local: `cd admin && npx --yes wrangler@4.69.0 dev --port 8788 --local-upstream localhost`
  (`--local-upstream` is needed because of the `routes` line), apply `migrations/` locally and load a seed, open `http://localhost:8788/admin/` with `preview_start {url}`.
  Julio uses it from his phone; Dario will mostly mark Sold from a phone.
- **Known rough edges**: the campaign piece picker sits flush against the list (no spacing); the two ES/EN pair editors are duplicated (`content.js` `pairBlock` and
  `campaigns.js`), extract one; date fields show the browser's US format; Contenido can edit text but cannot create or delete a record, and structure fields (dates, slugs, tags)
  are not editable there; there is no "Agregar pieza"; no bulk edit; no confirm-before-leave on an unsaved form; history lines show raw field names for campaigns; the empty states and
  error copy need a Spanish read-through; the "en construcción" tabs (Catálogo, Consultas y VIP group) are placeholders; the sign-in screen still shows whatever Access shows.
- Keep the rules: every screen Spanish, silver palette, no `unsafe-inline` for scripts (strict CSP, drift test), warnings never block, writes need `X-Requested-With: admin`,
  saves are guarded by `updated_at` (409 on a stale screen), every change writes an event row.
- Decide with Julio what "deeper" means before building (undo, drafts, preview, field-level help, per-role views); do not guess.

## Questions still open for Julio (group them in your first reply)
**Black Friday**: dates and hours (include Cyber Monday?); the offer (selected pieces at a campaign price, a percentage, a code) and whether the catalog price changes during it;
previous price shown or not (only a real one); URL (default `/campaigns/black-friday`, indexed or not); hero image file and terms text (validity, stock, the 7-day return policy);
WhatsApp as the call to action. **YouTube**: channel URL or handle and who owns it; all videos or a selection; language; how to list the archive (YouTube Data API key,
a Takeout/CSV export from Dario, or `yt-dlp` metadata); link-out or real embeds. **Inventory**: the current watches Excel, a jewelry source, the missing-piece default.
**Exportable catalog**: public by link or WhatsApp-gated, prices shown, token lifetime, schedule. **CRM**: what makes a client VIP, what it unlocks, for how long, who changes it (Dario's rules, never invented).

## New lessons from v17
- **Verify a team/host name against the live service before using it, and again after a rename.** Access issuers are `https://<team>.cloudflareaccess.com`; the Worker checks them.
  A rename left the old host 404 and the Worker secret stale. A fresh login (after clearing the session) fixed the phone.
- **`wrangler tail --status error` hides `console.error` lines** from invocations that still answered 403; tail without the filter.
- **An `[ai]` binding is remote-only**; with it in `admin/wrangler.toml`, `wrangler dev` needs a Cloudflare session. Add it with the photo step.
- **`routes` makes `wrangler dev` present requests as the route's host**, so the localhost-only dev bypass answers 503; use `--local-upstream localhost`. Locally, `X-Dev-Email`
  must name an `admin_users` row or you get 403; omit it to act as owner.
- **A name looked up before its record exists is negatively cached** (the zone's SOA minimum is 1800 s): a router can answer NXDOMAIN for half an hour; a phone on mobile data bypasses it.
- `r2 bucket domain add` answers "Domain already in use" (10052) when the dashboard already connected it; list first. `domain update --min-tls` resets `ssl_status` to pending briefly.
- `wrangler secret put NAME` accepts the value on stdin (`printf '%s' value | …`), so secrets never echo. `wrangler d1 migrations apply … --remote --config wrangler.d1.toml` needs `CI=1` to skip the prompt.
- The browser pane's screenshots can be a frame behind the DOM; read the DOM (`javascript_tool`) before concluding a click did nothing. `form_input` fills but may not fire app handlers: use it for plain fields.
- zsh: `echo =====` fails; quote globs. Background `wrangler dev` with `(cmd &)` and kill by `pkill -f "wrangler.*dev --port 8788"` and `pkill -f workerd`.
- Earlier lessons still apply (304 passthrough, `replaceChildren(null)`, `hourCycle: 'h23'`, sentence-scoped lint, null-prototype rows, one `.next` at a time, the workerd mismatch).

## Rules for assistants (unchanged)
Open PRs against `staging`, never `main`; say which environment every command touches (production account `33dbf148…`, dev account `183b9a43…`); never run `wrangler deploy`
for a production resource from a feature branch without Julio's word; production deploys, migrations on the real D1 and DNS changes each wait for his OK; never print or ask for a secret in chat;
no `Review` or `AggregateRating` markup; no invented credentials, prices, certifications or terms; `src/data/{faqs,about,precious-metals,articles}.ts` are not hand-edited after the first publish.

## Start now
1. Read the files above, `git log feat/pt-admin-worker -6`, check PR #10's CI, and re-run the six gates.
2. Reply with: the gate results, what you propose for the admin UI pass (a short list, ordered, with what you would show Julio first), and the questions above grouped so he can answer in one message.
   No pushes, no deploys, no migrations on the real D1 until he confirms.
