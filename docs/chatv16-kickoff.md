# Panama Treasures — chat v16 kickoff: go live with pt-admin, then photos

Paste everything below the line as the first message of a new session. It assumes
no memory of earlier chats. You need this file, `docs/chatv15-kickoff.md` (its
"Rules" and "Lessons" sections are still binding), `docs/chatv13-kickoff.md` and
the gameplan. **v15 built Steps 1–3 of the CMS locally; none of it has run against
a real Cloudflare service.**

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am
Julio (DATRUM); Dario is the client. Repo `github.com/dr-p1n/panama_treasures`.
I write in Spanish or English; answer in the language I used. Be terse.

## Read first, in this order
1. `docs/chatv15-kickoff.md` — the CMS plan, the Verite comparison, **Rules** and
   **Lessons** (all still binding).
2. `admin/README.md` — how the pt-admin Worker, roles, publish and the content
   pipeline fit together, plus the "hand-editing stops after the first publish" rule.
3. This file.

## Where the code is
Branch **`feat/pt-admin-worker`**, 5 local commits, **not pushed, no PR**:
`f8c60ee` Step 1 skeleton · `1d1ffd6` Step 2 inventory · `d7e11f0` formatting-only
normalisation of `precious-metals.ts` and `articles.ts` · `27c2159` content pipeline
and copy lint · `7c0304c` Contenido editor. It lives in the worktree
`.claude/worktrees/pt-admin-worker` (own `npm install` needed; see v15 Lessons).
Push to `main` = production deploy. **Confirm before pushing; never force-push.**
Preferred route: open a PR so `admin-tests.yml` runs, and let me merge.

Gates, all green at the end of v15 (re-run them before trusting this):
`npm run test:admin-worker` (108), `npm run test:content-roundtrip` (9),
`npm run test:d1-roundtrip` (A–D), `npm run test:record-publish`. Node 22.18+ is
needed (type stripping, `node:sqlite`).

## What exists (the `admin/` Worker, `pt-admin`)
- Vanilla JS, no build, no npm runtime deps. Access JWT verified in the Worker
  (RS256, JWKS cache, aud/iss/exp/nbf), fail-closed 503 with no config, localhost-only
  dev bypass (`DEV_ADMIN_EMAIL`). CSRF (`X-Requested-With`, same-origin `Origin`).
  Strict CSP mirrored in `admin/public/_headers`, with a drift test.
- Roles: owner (everything), editor (inventory, content, photos), sales (inventory
  status/price/box/papers, publish, leads). Deny by default. `OWNER_EMAILS` bootstraps owners.
- **Inventario**: list/filter/search, one-tap Disponible/Reservado/Vendido with
  Deshacer, price/box/papers (+ spec fields for owner/editor), per-field history,
  optimistic concurrency, "on the site" badges from `meta.published_state`.
- **Publicar**: dispatches `publish-inventory.yml`; 503 until `GITHUB_DISPATCH_TOKEN`
  exists; throttled to one dispatch a minute.
- **Contenido**: `faqs.ts`, `about.ts`, `precious-metals.ts`, `articles.ts` held in
  `content_records` (migration `0005`), ES/EN side by side, copy lint that warns and
  never blocks. The publish workflow regenerates those four files from D1.
- Migrations `0004_admin_users.sql`, `0005_content.sql`. Workflows: `admin-tests.yml`
  (new), `deploy.yml` (`paths-ignore: admin/**`), `publish-inventory.yml` (content
  export + "record the publish in D1").
- **Not built**: Users tab, leads board, photos/R2 upload, background removal.
  The old Next `/admin` is not retired. `/portal` and `docs/hosted-admin-setup.md`
  still describe the old flow.

## Step 0 — what is still on me (tell you as each lands; do not assume)
1. The watches Excel (`CATALOGO RELOJES.xlsx` found so far has only Marca/Referencia/Modelo).
2. Create D1 `pt-inventory` and R2 `pt-photos` in account
   `33dbf148af67da679f786bb131f21914`; I send you the `database_id` (not a secret)
   for `admin/wrangler.toml` (`REPLACE_WITH_DATABASE_ID`) and `wrangler.d1.toml`.
3. Bind `DB` to the Pages project `panamatreasures-ecommerce` in the dashboard.
4. `CLOUDFLARE_API_TOKEN` with D1 access; repo variable `D1_DATABASE_ID`.
5. `GITHUB_DISPATCH_TOKEN`: fine-grained PAT, *Actions: read & write* only.
6. Cloudflare Access app for `admin.panamatreasures.com`; then secrets `ACCESS_AUD`,
   `ACCESS_TEAM_DOMAIN`, `OWNER_EMAILS` on the `pt-admin` Worker.
7. `media.panamatreasures.com` on `pt-photos` (needed for Step 4).

**Go-live order for the Worker** (there is no `workers.dev` URL by design:
`workers_dev = false`, `preview_urls = false`; the only address is
`https://admin.panamatreasures.com`):
1. D1 + R2 exist → `database_id` into `admin/wrangler.toml`.
2. Create the Access app (self-hosted, `admin.panamatreasures.com`, an allow policy
   for the owner emails) → this gives the AUD tag and the team domain.
3. `cd admin && npx wrangler deploy` (route still commented out) → set the three
   secrets with `npx wrangler secret put …`.
4. Uncomment the `routes` custom-domain line in `admin/wrangler.toml`, deploy again.
   Attaching it creates the DNS record in the zone.
5. Apply migrations 0001–0005 to the real D1, run `seed-d1-from-watches.py` and
   `seed-content-from-data.mjs`, run `publish-inventory.yml` once by hand and
   **check it commits nothing on an unchanged D1**. Then open the admin as me and
   as an editor and a sales test user.

## The task, in order
**A. Walk me through Step 0 and the go-live order** with exact dashboard steps, one
item at a time, and verify each against the real service (`wrangler d1 execute`,
`curl` on the host, a real Access login). Anything you did not run against the real
service, say so. Do not push to `main` until I say.

**B. Dario's decisions, as a short Spanish list I can send him**: keep or reword the
About "Garantizamos la calidad / We guarantee the quality…", the "Garantía de
satisfacción" title, and the FAQ answer about sourcing a piece not in stock (the
lint flags all three); should the sales role keep inventory spec access and Publicar;
the Bvlgari diagono and Cartier santos sharing reference 1170902.

**C. Step 4 — photos.** R2 upload by raw body with magic-byte type detection (never
SVG/HTML), size cap, random keys, served from `media.panamatreasures.com`; background
removal (`@cf/briaai/RMBG-1.4`, needs an `AI` binding) and the pixel pipeline from
`src/app/portal/photos/pipeline.ts`; add the media host to `image-hosts.config.mjs`
and the CSP deliberately. Magic-byte validation and the pipeline port need no keys,
so they can be built and tested before Step 0 finishes.

**D. Step 5 — Users tab and leads board**, then retire the old Next `/admin`,
rewrite `docs/hosted-admin-setup.md` for the new host, and update the `/portal`
overview (do not relabel unbuilt phases as built; see the `portal-demo-surface` memory).

## New lessons from v15
- The asset layer answers `If-None-Match` with **304**; the Worker must pass 304
  through, or the browser sees a 404 and CSS arrives as `text/html`.
- `preview_start` runs the main checkout's `next dev`, which has the workerd
  mismatch. For the admin Worker run `npx --yes wrangler@4.69.0 dev --port 8788`
  in the background and kill it by port afterwards.
- `replaceChildren(null)` writes the text "null"; filter children.
- Use `hourCycle: 'h23'` for 24-hour times in `Intl`.
- Lint on guarantee wording must be sentence-scoped for negation, or disclaimers
  ("we do not guarantee…") false-positive.
- In tests, `node:sqlite` rows have a null prototype; spread them before deep-equal.
- zsh: `echo =====` fails; quote globs.

## Still open (not for this session unless I say)
Everything under "Still open from before" in `docs/chatv15-kickoff.md`, plus: a Sold
piece's URL 404s (needs a redirect that drops when the piece is Available again);
`scripts/test-admin-api.mjs` has two failing checks and retires with the old admin;
`src/data/*.ts` for the four managed modules must not be hand-edited after the first publish.

## Start now
1. Read the three files, then `git log feat/pt-admin-worker -6` and re-run the gates.
2. Reply with: the gate results, which Step 0 items you believe are done (ask me,
   do not guess), and the first dashboard step for me. No pushes, no deploys.
