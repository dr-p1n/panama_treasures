# Panama Treasures — chat v21 kickoff (fresh context): release to production, roles, hosted staging admin

Paste everything below the line as the first message of a new session. It assumes no memory of earlier chats.
**Numbering:** this is chat v21, following chat v20 (verify the staging preview, appointments, catalog, VIP, footer). The file name is `chatv21-fresh-kickoff.md` because
`docs/chatv21-kickoff.md` already exists from a different lineage (home-page copy, pre-admin); ignore that one unless Julio says otherwise. You need this file, `docs/chatv20-kickoff.md` (on branch `docs/chatv20-kickoff`; its **Rules** and
**Lessons** still bind), `docs/chatv19-kickoff.md` back to `docs/chatv15-kickoff.md`, `docs/entrega-pago2.md`, `docs/runbook-staff-login-and-admin-deploy.md`
and `admin/README.md` (current as of 2026-11-18).

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am Julio (DATRUM); Dario is the client, Daniel the shop's other owner.
Repo `github.com/dr-p1n/panama_treasures`. I write in Spanish or English; answer in the language I used. Be terse.

## Read first, in this order
1. `docs/chatv20-kickoff.md` (checkout `origin/docs/chatv20-kickoff` if it is not on your branch), then v19 ... v15 for **Rules** and **Lessons**.
2. `docs/entrega-pago2.md`, `docs/runbook-staff-login-and-admin-deploy.md`, `admin/README.md`, then this file.
3. Memory notes: `delivery-milestones`, `portal-demo-surface`, `palette-admin-vs-client` (admin black/silver/white/grey, gold only for client-facing pages),
   `calibre-102-test-campaign` (staging-only test campaign; never to `main`).

## Where the code is (2026-11-18)
- `origin/main` = `6256759` (production). A push to `main` redeploys the public site. Never push to `main`, never force-push; PRs go to `staging`.
- `origin/staging` = `567ab0e` (PR #16: main merged into staging, `.gitignore` conflict resolved, **`src/data/campaigns.json` set back to `[]` so calibre-102 cannot reach main**;
  `wrangler.toml` from PR #13 kept). Merged this session: #13 (`wrangler.toml`), #14 (appointments + catalog), #16.
- **Open PRs:** **#15** `staging -> main` (mergeable; Julio merges it; it redeploys the public site) · **#17** VIP menu + runbook (against `staging`, checks green, verified on its
  staging preview) · **#18** site chrome (STAFF link, address + WhatsApp in the footer, glass mobile menu, tighter photo corners, this file; against `staging`). Do not run a staging publish before #15 merges: it would write calibre-102 back
  into `campaigns.json`.
- Gates (Node 22.18+; run before trusting): `test:admin-worker` (163 on the VIP branch), `test:content-roundtrip` (9), `test:d1-roundtrip` (A-D), `test:record-publish` (3),
  `test:publish-workflow` (6), `test:campaigns-export` (5), `test:campaign-page` (7), `test:catalog-export` (4), `test:appointments` (7), `test:vip` (7), `test:jsonld`
  (102 pages with one campaign or none, after a full build). `npm run pages:build` is the real Cloudflare gate (run it with an empty and a one-campaign `campaigns.json`).
  The build rewrites `public/.well-known/security.txt`, `public/catalog.json`, `public/llms.txt`: `git checkout --` them before committing.

## What exists now (none of the new pages is in production yet)
- **Catalog `/catalog`**: prices, dated with the build date, `noindex`; print sheet (Save as PDF from the browser), Excel CSV (BOM, formulas neutralised), brand filter, link to `/compare`.
  Verified under the production CSP locally. The staging preview has **no CSP header** (the dev Pages project does not run `inject-csp`); production does.
- **Appointments**: `/appointments`, edge `GET|POST /api/appointments` (live free slots, max 2 confirmed per slot, 1-hour slots on the shop's hours, 12 h lead, 28 days, limits inside
  the insert, honeypot, no IP). Admin tab **Citas** (owner + sales): confirm / decline / cancel / done, a WhatsApp link with the confirmation text, a quote the shop records on *sell*
  appointments, ARCO delete. Hours (Mon-Fri 10-17, Sat 10-15) and consent text v1 are **unconfirmed** (`src/lib/appointment-logic.ts`).
- **VIP menu** (PR #17): migration `0009_vip.sql`, separate tables (never exported), `/vip` gate + `POST /api/vip/menu`, admin tab **VIP** (owner + editor), invite = code shown once
  (only a hash stored), `/vip#t=CODE`; private pieces/offers ES/EN; VIP appointments are flagged on the Citas board. See `admin/README.md`.
- Site chrome (PR #18): the **footer is the original look** (Julio rejected the glass footer and the gold gradients) plus the shop's address (Vía Belisario Porras, Frente a, C. Belén; Panamá;
  "Al lado de Repostería Aida" was removed from the footer only, it is still on the About page and in `layout.tsx`/`schema.ts`), the WhatsApp number (+507 6731-3004, via `/api/go/whatsapp`),
  and a **STAFF** link (bold, dark, gold rectangle, chest icon) to `https://admin.panamatreasures.com`. The **mobile menu** is a light translucent liquid-glass sheet (`.glass-panel` /
  `.glass-drop`, tuned until Julio liked the "light, see-through, not detailed" look). The About page's shop photo has tight (12 px) corners instead of the old organic shape.
  Julio dislikes: dark fills, gold gradients, rounded cards around footer text, wide corners.

## Environments, as verified on 2026-11-18
- **Production** (Dario's account `33dbf148af67da679f786bb131f21914`): D1 `pt-inventory` `ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1` has migrations **0001 to 0008** (0007 and 0008 applied
  2026-11-18 with Julio's OK; **0009 is not applied**), 70 pieces, 26 records, 0 campaigns, 0 appointments. Worker `pt-admin` still runs version `6df3ba28` (old code; has the leftover
  `AI` binding). Pages project `panamatreasures-ecommerce` (direct upload, deploy from GitHub Actions `deploy.yml`) has `nodejs_compat` + `DB` on its Production environment.
- **Staging** (dev account `183b9a43d519556ac6cf31da8f58da77`): D1 `pt-inventory-staging` `58371380-aa62-42c1-b906-65d060d78ac4` has migrations **0001 to 0009** (0009 applied with Julio's yes; VIP verified on the PR #17 preview with a test invite that was then deleted); campaign `calibre-102`
  still in the D1 (test); 0 registrations, 0 appointments, 0 VIP rows. Dev Pages project `panamatreasures` (Git integration; previews per push). Branch aliases are cut to 28 characters
  (`feat-v20-appointments-catalo...`). **No hosted staging admin Worker.**
- `wrangler.toml` (repo root) now makes the files the source of truth for Pages flags/bindings: `[env.production]` mirrors production's dashboard (nodejs_compat, 2024-09-23, DB),
  `[env.preview]` gives previews `nodejs_compat` and the staging DB. If production's dashboard flags/binding change, change the file too. Local `wrangler pages dev` needs
  `--compatibility-flag nodejs_compat --compatibility-date 2026-03-27` (the top level has no flag).

## Julio's decisions (still binding)
- Earlier decisions in `docs/chatv20-kickoff.md` stand (roles, bulk edit / Vaciar, "Dónde se ve", appointments, catalog, hosted staging admin, YouTube TBD).
- **VIP:** invite links only (no client accounts); the secret menu = private pieces, private offers, and a private booking route; staff login branding = Cloudflare Access dashboard steps
  (no custom login in code). VIP admin access is owner + editor (sales never) unless Julio changes it.
- Footer: original look, with address + WhatsApp + STAFF link. Mobile menu: liquid glass (light, translucent).
- Billing: Julio planned to bill Pago 2 on 2026-11-19. Be honest about status: catalog + appointments + VIP + campaigns are built and verified on staging, **not** in production; YouTube
  panel, roles/Usuarios, a real production Publicar, and the Mother's Day content are not done.

## Order I propose
1. Julio merges #17 and #15 (after he reads #15's file list: `campaigns.json` must be `[]`). Then, each step waiting for his OK: apply **0009** to production (`migrations list` first, scratchpad
   config pinned to `33dbf148…`, `CI=1`); deploy `pt-admin` from merged `main` (`docs/runbook-staff-login-and-admin-deploy.md`; 0009 must be on production first); the first real Publicar
   (also empties 5 stale Sold entries in `scripts/_status-overrides.json`); then the real Black Friday campaign with Dario's data, staging first.
2. Roles and the Usuarios tab (on-shift schedule, deactivate, labels) with the Access steps written for Julio.
3. Hosted staging admin Worker (dev account, Access on the dev account: Julio's dashboard step).
4. "Dónde se ve" labels, bulk edit, "Vaciar catálogo".
5. YouTube panel; catalog photographs (Pago 3) when they arrive.
6. Leftovers: one ES/EN pair editor, Spanish read-through of empty states, cleanup of unsaved uploads, a WAF rate-limit on `POST /api/campaigns/register`, `/api/appointments` and
   `/api/vip/menu` (dashboard steps for Julio).

## Waiting on Julio / Dario
Emails and roles (Dario, Daniel, Julio, Daniel's mother, staff); the on-shift default; confirm shop hours; consent texts read by the shop; Black Friday and Mother's Day details (dates, hours,
offer, whether a previous price is shown (only a real one), hero image, terms text); teaser price before a campaign starts; YouTube channel; the watches Excel and a jewelry source;
the Access login branding (dashboard); the cost decision he parked for Tuesday night. Never invent a discount, a "was" price or a term.

## New lessons from v20
- A dev Pages preview 503 "no nodejs_compat" is a project setting, not a code bug: read both projects with `wrangler pages download config <project>` (read-only) before touching anything.
- The staging preview URL is in the "Cloudflare Pages" check's summary (`gh api repos/.../commits/<branch>/check-runs`); the branch alias is truncated to 28 characters.
- Production and staging D1 migrations: the auto-mode classifier blocks `migrations apply` until Julio says yes in chat for that environment; ask, then run it. `d1 migrations list` first.
- A test that asserts the repo's own `campaigns.json` is `[]` fails on staging; fixtures must create their own empty file.
- A regex-based "no third-party import" test can trip on a comment containing `... from "..."`; keep comments free of the word pattern `imports`/`from "` text.
- `cat > file` with no heredoc waits on stdin and hangs the shell; always write files with the Write tool or a heredoc.
- Do not poll CI; the app monitors PRs. To wait for a deploy, a bounded `until` loop on the preview URL is fine.
- Earlier lessons still apply (see v20 and earlier): zsh quoting, `X-Dev-Email` must name an `admin_users` row, the browser pane caches and shows stale frames (read the DOM), etc.

## Rules for assistants (unchanged)
Open PRs against `staging`, never `main`; say which environment every command touches (production `33dbf148…`, dev `183b9a43…`); never run `wrangler deploy` for a production resource from a feature
branch; production deploys, migrations on the real D1 and DNS changes each wait for Julio's OK; never print or ask for a secret in chat; never enter card or payment details; no `Review` or
`AggregateRating` markup; no invented credentials, prices, certifications or terms; every admin screen in Spanish, silver palette, no `unsafe-inline` for scripts, warnings never block,
writes need `X-Requested-With: admin`, saves are guarded by `updated_at`, every change writes an event row; a registration, appointment or invite label is personal data (none in an event, a log or a URL;
no IP stored); `src/data/{faqs,about,precious-metals,articles}.ts` are not hand-edited after the first publish; you do not change WAF or other security settings, you give Julio the exact steps.

## Start now
1. Read the files above, `git log origin/staging -5`, check `git status` and the state of PRs #15, #17 and the footer PR, create a branch from `origin/staging`, re-run the gates.
2. Reply with: the gate results; the state of the open PRs; then the grouped questions for Julio (what he must merge or approve, and the items under "Waiting on Julio / Dario").
   No pushes to `main`, no deploys, no migrations on the real D1 until he confirms.
