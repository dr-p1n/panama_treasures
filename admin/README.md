# pt-admin

The Panama Treasures admin: one Cloudflare Worker at `admin.panamatreasures.com`, vanilla JS, no build,
no npm runtime dependencies (`wrangler` is the only tool). It is a separate deployment from the Next site
on Pages and never touches it. Same D1 (`pt-inventory`); migrations stay in the repo's root `migrations/`.

Status: **Steps 1 to 3 built, not deployed**. Access verification, roles, headers, shell, and the inventory
editor (list, one-tap Disponible / Reservado / Vendido with undo, price, box, papers, specs for editors,
history, Publicar) and the content editor (Contenido: FAQs, About commitments, what the counter buys, buying steps,
articles, Spanish and English side by side). Catálogo (photos) and Consultas y VIP group (leads) are still "en construcción". There is no Usuarios screen: people are added through `admin_users` and `OWNER_EMAILS`.

## Inventory and publishing

- `GET /admin/api/inventory`, `GET|PATCH /admin/api/inventory/<id>`: watches only; ids and slugs are never editable.
  Sales may change status, price, box and papers; owner and editor also brand, model, reference, movement, case size.
  Every changed field writes an `item_events` row (who, when, old, new) and bumps `meta.last_change_at`, in one guarded
  batch: a concurrent edit makes the whole save a no-op (409), and `expectedUpdatedAt` catches a stale phone screen.
- **"On the site" badges** come from `meta.published_state`, which `scripts/record-publish-to-d1.py` writes at the end of
  every `publish-inventory.yml` run (slug -> status, price, box, papers of what the importer kept). A piece missing from it
  that passes every local rule is shown as "sin foto". Local rules (price $50 to $50,000, excluded brands, no model) are
  mirrored from the importer and a test fails if they drift.
- **Publicar** = `POST /admin/api/publish` dispatches `publish-inventory.yml` through the GitHub API. Needs the secret
  `GITHUB_DISPATCH_TOKEN` (fine-grained PAT, Actions: read & write on this repo, nothing else); without it the button is
  disabled and the API answers 503. One dispatch a minute. Optional vars: `GITHUB_REPO`, `GITHUB_WORKFLOW`, `GITHUB_REF`, `GITHUB_API_BASE`.
  **Environments:** `GITHUB_REF` decides which branch the workflow runs on (default `main` = production). A testing admin sets
  `GITHUB_REF=staging`; `publish-inventory.yml` then commits to `staging`, never dispatches the production deploy, and needs its own
  `STAGING_CLOUDFLARE_ACCOUNT_ID`, `STAGING_D1_DATABASE_ID` and `STAGING_CLOUDFLARE_API_TOKEN` (it refuses the production account).
  `npm run test:publish-workflow` fails if a change would let a staging run reach `main`.

## How a request is decided

1. **Access** (`src/lib/access.js`): the `Cf-Access-Jwt-Assertion` must verify inside the Worker
   (RS256, signature against the team's certs, audience, issuer, expiry). No Access config means 503 on
   every host, assets included (`run_worker_first`).
2. **Host**: must be `ADMIN_HOST` (or localhost in dev).
3. **Role** (`src/lib/roles.js`): `OWNER_EMAILS` (bootstrap, cannot be lowered) or an active
   `admin_users` row. Anyone else gets 403, so adding someone in Access alone gives them nothing.
   Owner: everything. Editor: inventory, content, photos. Sales: inventory and leads. Unknown routes: owner only.
4. **Writes** need `X-Requested-With: admin` and a same-origin `Origin`.

Everything a shop owner can see is Spanish first; the English `code` in an error is for whoever sets it up.

## Local

```bash
cd admin
cp .dev.vars.example .dev.vars                      # DEV_ADMIN_EMAIL=dev@localhost (localhost only)
npx --yes wrangler@4.69.0 d1 migrations apply DB --local
npx --yes wrangler@4.69.0 dev --port 8788           # http://admin.localhost:8788/admin/
curl -H 'X-Dev-Email: someone@x.com' localhost:8788/admin/api/me   # act as another user (needs an admin_users row)
npm test                                            # node --test, no dependencies
```

The dev bypass is ignored as soon as `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` are set.

## Deploy (not yet)

Needs Step 0: the real `database_id` in `wrangler.toml`, the Access application for
`admin.panamatreasures.com`, the secrets `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `OWNER_EMAILS`, and the
custom-domain `routes` line uncommented (it creates a DNS record, so it is a deliberate step).

## Content (site copy)

- `src/data/{faqs,about,precious-metals,articles}.ts` keep their types, comments and helpers in git; **D1 owns the text of the
  managed exports** (`scripts/content-modules.mjs` lists them). Once the first publish has run, do not hand-edit those literals:
  the next publish regenerates them from `content_records` and your edit is lost.
- `node scripts/seed-content-from-data.mjs --out seed.sql`, then `wrangler d1 execute pt-inventory --remote --config
  wrangler.d1.toml --file seed.sql` (once; `INSERT OR IGNORE`, never overwrites an admin edit).
- `node scripts/export-content-from-d1.mjs` (run by `publish-inventory.yml`) replaces just the exported literals and formats
  with prettier 3.5.3. `npm run test:content-roundtrip` is the gate: unchanged D1 regenerates the files byte-for-byte, one edit
  changes one line. Needs Node 22.18+ (reads `.ts` and `node:sqlite` without flags).
- The editor changes only `xxxEs` / `xxxEn` fields. Ids, slugs, tags, dates and tabs are structure and cannot be edited here.
  Saves are guarded like inventory (409 on a stale screen) and write `content_events`.
- **Hard-rule warnings** (`public/admin/lint.js`, shared by the Worker and the browser, never blocking): guarantee or
  certification wording (a negation in the same sentence is a disclaimer, not a claim), review markup, hype, a missing
  Spanish or English half, mismatched paragraph counts, `[[CONFIRM]]` placeholders.
