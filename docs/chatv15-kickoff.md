# Panama Treasures — chat v15 kickoff: the CMS rollout

Paste everything below the line as the first message of a new session. It assumes
no memory of earlier chats. **v14 was only ever pasted, never committed**, so its
still-relevant parts are carried over here; you need only this file, the v13
kickoff and the gameplan.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am
Julio (DATRUM); Dario is the client. Repo `github.com/dr-p1n/panama_treasures`,
branch `main`, Next.js 15 → `@cloudflare/next-on-pages` → Cloudflare Pages.
I write in Spanish or English; answer in the language I used. Be terse.

## Read first, in this order
1. `docs/chatv13-kickoff.md` — environment, deploy, schema layer, copy rules, the
   decisions not to reverse. Everything in it about environment is still true.
2. `docs/gameplan-cloudflare-apps.md` — the plan for catalog, admin/CMS, quote
   pipeline and Buril/Quilate. **Decision 1 is settled: D1 is the source of truth;
   the public pages stay prerendered from a snapshot exported from D1.** Phase 1
   (inventory in D1) is built, not live.
3. This file.

Then `git fetch` and work from a fresh `origin/main` in a new worktree. Check
`git log origin/main` for the last real commit: at the time of writing it is
`080a108` (portal jewelry tab) or `baabcb8` (Spanish by default) if I pushed it.
Push to `main` = production deploy (no previews). Confirm before pushing unless I
say "push". Never force-push. Before every push: `npm run build` (nothing else
using that `.next`), `npm run test:jsonld` (expect "pages with JSON-LD: 99",
never 0), `npm run test:d1-roundtrip`, then revert the three regenerated files
(`public/catalog.json`, `public/llms.txt`, `public/.well-known/security.txt`).

## What shipped last session (all on `main` unless noted)
- **Footer Google rating + reviews** now read `src/data/google-reviews.json`.
  `scripts/fetch-google-reviews.mjs` + `.github/workflows/google-reviews.yml`
  refresh it weekly from the Places API (New), **inert until the
  `GOOGLE_PLACES_API_KEY` secret exists**. I declined Google Cloud's $30
  prepayment, so there is no key and the footer stays hand-copied for now.
  Replying to reviews needs the Business Profile API (owner OAuth + Google's
  access approval), not Places. Display only, no `Review` markup, ever.
- **Trade-in table**: the row is "Fine jewelry" / "Joyería fina" and the shop
  sells it (We Sell is a check). The gold/silver/coins vs hero-copy contradiction
  is still open with Dario.
- **D1 inventory pipeline (Phase 1)**: `migrations/0001–0003`,
  `scripts/seed-d1-from-watches.py`, `scripts/export-d1-to-csv.py`, the importer's
  optional `Id`/`Slug` columns, `npm run test:d1-roundtrip` (byte-identical gate),
  `.github/workflows/publish-inventory.yml`, `wrangler.d1.toml` (deliberately not
  `wrangler.toml`). **Nothing has run against a real D1.** Needs Phase 0 below.
- **`/portal` demo**: a placeholder **Jewelry & gemstones** tab (invented sample
  rows, labelled, edits in-tab only, Promote disabled, "not built"). It is
  imported by the portal alone; keep it out of the sitemap, schema and exports.
- **Admin and portal are Spanish only.** `LanguageProvider` takes `forceLang`;
  `/admin` and `/portal` pass `"es"`, so the language is fixed and there is no EN
  toggle (the public site stays bilingual). **House rule from now on: every admin
  screen, message and error a shop owner can see is Spanish.** Identifiers and
  setup diagnostics (Access, `GITHUB_TOKEN`, CSV structure) stay English; so do the
  English halves of `t('es','en')` pairs, now unused there. Not yet done: the
  `admin:` commit messages the panel lists are still English field names, and two
  sentences in the portal still say "demo" instead of "vista previa".
- **The portal is a link, not a demo.** It is live at
  `https://panamatreasures.com/portal` (Cloudflare Pages); Julio sends the link
  instead of presenting. It still says the data and edits are simulated, which
  must stay true and visible.
- The `/portal` overview still describes the **GitHub staging → promote → rebuild**
  flow. That is accurate for the admin that is built and sealed. Update it when the
  new admin ships; do not quietly relabel unbuilt phases as built (see the
  `portal-demo-surface` memory note).

## The task: roll out the CMS, the way Verite's works
Verite Producciones' admin is the model. It lives on this machine:
`/Users/jelv/Desktop/backup 23.2.2026/DATRUM/DATRUM projects/Verite ::/verite-sip-platform`.
**Read before designing anything:** `CLAUDE.md`, `README.md` (sections Admin,
Roles, Uploads, Security headers and CSP, Quote numbers), `src/lib/access.js`,
`roles.js`, `admin-db.js`, `admin-validate.js`, `src/routes/admin.js`,
`public/admin/`, migrations `0009_admin_users`, `0027_roles_editor_sales`, and
`test/`. It is another client's project: **read it, copy patterns, never copy its
copy, branding or data, and never paste its secrets or `.dev.vars`.**

What Verite's system is, so we agree on "similar":
- **One Cloudflare Worker, vanilla HTML/CSS/JS, no framework, no build, no npm
  runtime dependencies; `wrangler` is the only tool.** Server-rendered public
  pages; the admin is a mobile-first SPA served by the same code.
- **D1 is the single source of truth**; R2 holds media; Resend sends mail;
  Turnstile guards public forms; a cron cleans up.
- **Access is verified inside the Worker** (RS256 JWT from `Cf-Access-Jwt-Assertion`,
  signature, audience, issuer, expiry), not just at the route. **No Access config =
  503 on every host (fail closed).** Writes also need `X-Requested-With` and a
  matching `Origin`.
- **Roles**: Access proves *who*; an `admin_users` table says *what they may do*
  (owner / editor / sales, deny by default, `src/lib/roles.js` + tests); an
  `OWNER_EMAILS` secret bootstraps the first owners, who cannot be lowered or
  removed from any screen.
- **Editors**: catalog, projects, articles, media, bilingual **copy blocks
  (`content_blocks`) edited with ES and EN side by side**; hard-rule checks run on
  save and show warnings, never blocking.
- **Uploads** go to R2 by raw body; the type is decided by magic bytes
  (never SVG/HTML), size-capped, random keys, served from `/media/<key>`.
- **Seeds are idempotent** (`INSERT OR IGNORE`, never overwrite an owner's edits);
  every data change is a numbered migration plus the same change in `seed/`.
- **Strict CSP, no `'unsafe-inline'`**; headers set in the Worker and mirrored in
  `public/_headers`, with a test that fails if they drift.
- Workflow: **draft copy in chat → approval → migration/seed → screenshot.**
  Anything missing is `[[CONFIRM: …]]` and is hidden from the public page.

### How Panama Treasures differs, and what that decides
| Verite | Panama Treasures |
|---|---|
| Public site is rendered by the same Worker, live from D1 | Public site is Next on Pages, **prerendered**; Decision 1 keeps it that way. D1 reaches it only through the publish job. |
| Admin hostname blocked on Bluehost DNS, so a second deployment on workers.dev | `panamatreasures.com` DNS is on Cloudflare (account `33dbf148…`), so a **custom domain `admin.panamatreasures.com` works** |
| Content is mostly `content_blocks` rendered at request time | Copy is inline `t('es','en')` in components **plus** the data modules mirrored into JSON-LD (`faqs.ts`, `about.ts`, `precious-metals.ts`, `articles.ts`). CMS scope = those modules and the inventory first; inline `t()` copy stays in code for now. |

**Recommended architecture (confirm with me in your first reply, it reverses one
line of the gameplan):** a **separate `pt-admin` Worker** in `admin/` of this repo,
Verite-style vanilla, bound to the same D1 and an R2 bucket, behind Access at
`admin.panamatreasures.com`. The Next site is untouched. The old Next `/admin`
(GitHub Contents API, `catalog-staging`) is retired once the Worker admin covers
it. The gameplan said "admin inside the Next app"; I now want Verite's separation
because it needs no Next runtime constraints, no `GITHUB_TOKEN` with write scope,
and it is a template DATRUM can reuse for the next client.
Content edits flow **admin → D1 → publish workflow → generated `src/data/*.ts` →
build → deploy**, the same path the inventory already takes, so `test:jsonld` and
the CSP injection keep working.

### Build order — one step at a time, stop and summarise after each
**Step 0 — Phase 0, mostly on me.** I will tell you as each lands; do not assume.
1. The watches Excel (still missing: not in the repo, Downloads, Desktop or
   Documents; the October catalog was built from the PDF). **Ask me for it.**
2. Create D1 + R2 in account `33dbf148af67da679f786bb131f21914`
   (`npx wrangler d1 create pt-inventory`, `npx wrangler r2 bucket create pt-photos`);
   send you the `database_id` (an identifier, not a secret) for `wrangler.d1.toml`.
3. Bind `DB` to the Pages project `panamatreasures-ecommerce` in the dashboard
   (**not** a `wrangler.toml`; it can take over the project's bindings and compat
   flags). Bindings apply per deployment.
4. `CLOUDFLARE_API_TOKEN` allowed to use D1; repo variable `D1_DATABASE_ID`.
5. The Cloudflare Access application (`docs/hosted-admin-setup.md` has the steps;
   now for `admin.panamatreasures.com`), with `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`,
   `OWNER_EMAILS`. Dario/account-owner task. **Until it exists the admin is 503,
   by design.**
6. Then: apply migrations, seed D1, run `publish-inventory.yml` once by hand and
   check it commits nothing on an unchanged D1.

**Step 1 — the Worker skeleton.** `admin/` with `wrangler.toml`, host routing,
Access verification ported from Verite's `access.js`, roles, fail-closed 503,
security headers + test, local dev bypass (`DEV_ADMIN_EMAIL`, localhost only),
`node --test`. Spanish UI. Nothing editable yet. Tests first for the JWT cases
(valid, wrong audience/issuer, expired, tampered, `alg: none`, no config).

**Step 2 — inventory editor on D1.** List, filter, edit price / status / box /
papers, writing `items`, `watch_specs`, `item_events`. Replace the GitHub flow
with a **Publish** button that dispatches `publish-inventory.yml` (needs a
fine-grained PAT with *Actions: read & write* only, as the Pages/Worker secret
`GITHUB_DISPATCH_TOKEN`) and an "unpublished changes" banner from `meta`
(`last_change_at` vs `last_published_at`; the workflow does not write the second
yet). Show "not on site: no photo / price out of range" badges, because the
importer silently drops those pieces. One-tap Sold/Reserved on a phone: the whole
"live catalog" idea depends on Dario marking sales promptly.

**Step 3 — content editor.** `content_blocks` + editors for the data modules with
ES/EN side by side, the hard-rule warnings (see "Rules"), `[[CONFIRM]]` hiding,
and an export step that regenerates those `src/data/*.ts` files in the publish
job. Draft → my approval → seed.

**Step 4 — photos.** R2 upload with Verite's magic-byte checks; background removal
(`@cf/briaai/RMBG-1.4`, needs an `AI` binding) and the pixel pipeline already
written in `src/app/portal/photos/pipeline.ts`; new photos referenced by R2 URL
(add the host to `image-hosts.config.mjs` and the CSP deliberately).

**Step 5 — Users tab and the leads board** (gameplan Phase 5, quote → lead log),
then gameplan Phases 3–6 (jewelry/gemstones catalog, dated self-serve catalog,
Buril/Quilate live).

## Rules (carry-over, all still binding)
- Tone: restrained, specific, no hype. A small physical boutique, not a
  marketplace. **Never invent credentials, certifications, valuation guarantees,
  provenance or reviews.** Certificate, origin and treatment fields render only
  when Dario has entered them.
- **No `Review` / `AggregateRating` markup anywhere**; the validator fails on it.
- The admin's hard-rule checks should warn on: a price outside $50–$50,000 (the
  importer drops it), copy that states a certification/guarantee, review markup,
  a missing English or Spanish half.
- Copy lives in `t('es','en')`, both languages change together; data-module copy
  is edited in `src/data/`, never in a second copy in a component.
- **Do not hand-edit `src/data/watches.ts` / `watches.json`**; they are generated.
- Mozilla Observatory stays **A+**; the public CSP is per-route hashes from
  `scripts/inject-csp.mjs`. The admin Worker gets its own strict CSP.
- Runtime env on the Next side via `getRequestContext().env`
  (`src/lib/runtime-env.ts`), never `process.env`. Variables bind per deployment.
- Never use the other Cloudflare account (`Panamatreasurestech@gmail.com`,
  `panamatreasures.pages.dev`) for production. Never repoint the apex.

## Still open from before (not for this session unless I say)
- Cartier "Tank Solo" 3765 (photo is a Ballon Bleu); Rolex "Submariner" 116200
  duplicates the Datejust ref; the second Rolex "Yachtmaster" 116655 ($18,000,
  photo is a GMT-Master II); Omega Lady Seamaster ST796.0811's photo has a hand in
  frame. The two Cartier 2324 are probably sold. Rename model labels only on the
  Excel's word or Dario's.
- A Sold piece's URL 404s today (no page, no tombstone). Fix before sales volume
  matters; a redirect must also drop when the piece returns to Available.
- Check the H1 font in a real browser (Nunito vs fallback); photo weight
  (~310 KB average); ~59 orphan photos in `public/images/watches/catalog/`;
  FAQ answers need Dario's read; `/sell-to-us` duplicates its own steps; store
  coordinates; delete `public/type-specimen.html`.
- `scripts/test-admin-api.mjs` has two failing checks (CRLF assumption; the
  October CSV is LF). Fix or retire it with the old admin.

## Lessons (each cost time)
- **Never run two things on the same `.next`.** `npm run build` while `next dev`
  runs, and also `npm run test:admin-api` (it starts its own `next dev` in the same
  directory), clobber it; the preview then shows stuck loaders and 404 chunks.
  Stop the preview first; `rm -rf .next` after.
- The repo's root `node_modules` has a workerd platform mismatch; **every
  worktree needs its own `npm install`**. To preview a worktree with the preview
  tool, point a local (git-ignored) `.claude/launch.json` entry at it with
  `npm --prefix <worktree> run dev -- -p <port>`, then remove the entry.
- In zsh, quote globs: `grep --include='*.ts'`, or the command fails silently.
- When I say it's "not centred / not straight", **measure** (DOM rects). When what
  I see contradicts what you see, **ask which environment I'm looking at**.
- Preview screenshots can show mid-transition frames; read the DOM or wait.
- Quote review text verbatim; don't state numbers you haven't read.
- If something needs dashboard or credential access you don't have, hand back
  exact steps. If you didn't run it against the real service, say so.

## Start now
1. Read the three files and Verite's list above.
2. Reply with: the architecture confirmation (separate `pt-admin` Worker?), what
   you would reuse from Verite versus rewrite, and the exact Step 0 items still
   blocking you. No code until I confirm.
