# Panama Treasures — chat v22 kickoff: Cloudflare dashboard session with the shop (staff login, Access, WAF)

Paste everything below the line as the first message of a new session. It assumes no memory of earlier chats.
**Numbering:** chat v22 follows chat v21 (`docs/chatv21-fresh-kickoff.md`: release to production, roles, hosted staging admin). Its **Rules** and **Lessons** still bind.
Current as of 2026-11-18 evening.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am Julio (DATRUM); Dario is the client, Daniel the shop's other owner.
Repo `github.com/dr-p1n/panama_treasures`. I write in Spanish or English; answer in the language I used. Be terse.
**Today's job:** I am meeting the shop in a little while to do the Cloudflare **dashboard** steps that only they (or I, on their account) can do. You prepare me and verify afterwards. You do not change security settings yourself: you give exact steps and check the result.

## Read first
1. `docs/chatv21-fresh-kickoff.md`, then `docs/chatv20-kickoff.md` (Rules, Lessons), `docs/runbook-staff-login-and-admin-deploy.md` (section B: branded staff login), `admin/README.md`.
2. Memory notes: `delivery-milestones`, `portal-demo-surface`, `palette-admin-vs-client` (admin black/silver/white/grey; gold only on client-facing pages), `calibre-102-test-campaign`.

## Where everything is (2026-11-18)
- **Production is fully released.** `origin/main` = `b907615` (PR #21 merged; the site deploy succeeded). `/`, `/catalog`, `/vip`, `/appointments` answer 200 at panamatreasures.com.
  Includes catalog, appointments, VIP menu, campaigns code, Google rating 4.7 (59 reviews, manual in `src/data/google-reviews.json`), compact cookie banner, **Nueva pieza + watch photos** (PR #22).
- **Production D1** `pt-inventory` `ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1` (account `33dbf148af67da679f786bb131f21914`, Dario's): migrations **0001 to 0010** applied. 70 pieces, 26 content records, 0 campaigns, 0 appointments, 0 VIP, 0 uploaded photos.
- **`pt-admin` Worker** (production, `admin.panamatreasures.com`): version `0cebc0ca` (deployed from `main` b907615). Rollback targets: `ea966f12` (previous), `6df3ba28` (oldest). Bindings DB, PHOTOS, ASSETS, ADMIN_HOST; secrets `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `OWNER_EMAILS`, `GITHUB_DISPATCH_TOKEN` (names only; never read or print values).
- **Staging** (dev account `183b9a43d519556ac6cf31da8f58da77`): D1 `pt-inventory-staging` `58371380-aa62-42c1-b906-65d060d78ac4`, migrations 0001 to 0010; campaign `calibre-102` still there (test; it must never reach `main`; `campaigns.json` is `[]` on both branches). No hosted staging admin.
- **`admin_users` in production** (read it again before you write; another chat inserted a row in parallel once): four active owners (Dario's shop address, `jldatrum`, `panamatreasurestech`, and `dan3.d@hotmail.com`) and one **deactivated** row (`ptytreasurestech@gmail.com`, a typo of mine, `active = 0`). Emails are personal data: do not paste them in docs or PRs. `OWNER_EMAILS` (secret) also grants owner and cannot be lowered from any screen.
- **The panel has two gates:** Cloudflare Access (who may reach the site) and the Worker (an `OWNER_EMAILS` entry or an active `admin_users` row, else 403). There is no Usuarios screen yet: adding someone = a row in `admin_users` (you, with my yes) **and** their email in the Access policy (the shop's dashboard).
- Gates (Node 22.18+): `test:admin-worker` 176, `test:content-roundtrip` 9, `test:d1-roundtrip` A-D, `test:record-publish` 3, `test:publish-workflow` 6, `test:campaigns-export` 5, `test:campaign-page` 7, `test:catalog-export` 4, `test:appointments` 7, `test:vip` 7, `test:watch-photos` 5, `test:jsonld`. `npm run pages:build` is the real Cloudflare gate.

## What the meeting must settle (dashboard, on Dario's account `33dbf148…`)
Julio or Dario do these; you write the exact click path, wait for what they report, and verify what can be verified from outside.
1. **Login screen only offers "Cloudflare".** The Access login page for `admin.panamatreasures.com` (title "Panama Treasures - staff portal") shows a single method; the **One-time PIN** is missing and Dario used it before. Fix: Zero Trust -> Settings -> Authentication -> Login methods (add One-time PIN if absent), then Access -> Applications -> `admin` -> Edit -> Login methods: tick One-time PIN.
2. **Access policy emails.** The `admin` app's Allow policy must include (Include -> Emails) every active owner above. Ask them to read out any Require / Exclude rules before saving. Without this, Access stops people before the panel.
3. **Branded staff login** (runbook section B): logo, header text "Panama Treasures · Panel del equipo", black background, Spanish "access denied" text. Palette black/silver/white/grey, no gold.
4. **WAF rate limits** (security setting: steps only): `POST /api/campaigns/register`, `POST /api/appointments`, `POST /api/vip/menu` on panamatreasures.com. Propose a rule (for example 10 requests per minute per IP, action Block 10 minutes) and let them confirm the numbers.
5. **Sign-in test with an owner**, then walk the new screens: Inventario -> **Nueva pieza** (create, then open Editar -> Foto, upload a JPG/PNG), Citas, VIP, Campañas. A test piece without a photo is "sin foto" and is not published; nothing reaches the public site until someone presses Publicar. Afterwards you read D1 (read-only) to confirm the rows, `item_events`, and `item_photos`, and the test piece's state.
6. **Decide before the first real Publicar:** it also empties 5 stale Sold entries in `scripts/_status-overrides.json` and copies uploaded photos into the site. Do not run it without my yes.

## How to work in this environment
- **Wrangler:** the repo's `node_modules/wrangler` fails on this Mac (workerd platform mismatch). Use the global `/opt/homebrew/bin/wrangler` (4.69.0). It is logged in (OAuth) as `panamatreasurestech@gmail.com`, which sees **both** accounts. Always pin `CLOUDFLARE_ACCOUNT_ID` and say which environment a command touches; `CI=1`.
- **D1 commands** use a scratch config: production `wrangler.d1.toml` from a worktree of `origin/main` (database `pt-inventory`), staging a scratch toml with the staging id. `migrations list` first. Read-only queries are fine; a write to the real D1 waits for my yes in chat.
- Your checkout may hold untracked catalog folders that collide with tracked files on `staging`: work in `git worktree add` copies under the scratchpad instead of switching branches.
- `wrangler dev` with the production `routes` line makes the Worker see the production host: copy the config without `routes` for a local run. Local admin needs `admin/.dev.vars` (`DEV_ADMIN_EMAIL=...`), migrations applied with `--local`, and seed rows.
- BSD `sed -i ''`; write files with the Write tool or a heredoc; do not poll CI (the app monitors PRs); a bounded `until` loop on a preview URL is fine.

## Rules (unchanged, they bind)
Open PRs against `staging`, never `main`; I merge `staging -> main`. Say which environment every command touches. Never run `wrangler deploy` for a production resource from a feature branch. Production deploys, migrations on the real D1, DNS and Access changes each wait for my OK. Never print or ask for a secret in chat; never enter card or payment details. No `Review` or `AggregateRating` markup. No invented credentials, prices, terms or discounts. Admin screens in Spanish, silver palette, no `unsafe-inline` for scripts. You do not change WAF or other security settings: you give the exact steps.

## Still open after the meeting
Black Friday campaign (dates, offer, prices, terms ES/EN, hero image, WhatsApp text; staging first); the watches Excel and a jewelry source; Mother's Day content; YouTube panel; the **Usuarios** screen (so owners can invite members without a developer), roles/on-shift schedule; hosted staging admin Worker; "Dónde se ve" labels, bulk edit, "Vaciar catálogo"; one ES/EN pair editor; confirm shop hours and the consent texts. Billing status, honestly: catalog, appointments, VIP, campaigns, Nueva pieza and photos are built and deployed; YouTube, Usuarios, a real Publicar and Mother's Day content are not.

## Start now
1. Read the files above and `git log origin/main -5`; check `admin_users` (read-only) and that `admin.panamatreasures.com` still answers an Access redirect (not 200).
2. Reply with a one-screen checklist for the meeting (the six items above, with the exact click path), then wait for what they report.
