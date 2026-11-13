# pt-admin

The Panama Treasures admin: one Cloudflare Worker at `admin.panamatreasures.com`, vanilla JS, no build,
no npm runtime dependencies (`wrangler` is the only tool). It is a separate deployment from the Next site
on Pages and never touches it. Same D1 (`pt-inventory`); migrations stay in the repo's root `migrations/`.

Status: **Steps 1 and 2 built, not deployed**. Access verification, roles, headers, shell, and the inventory
editor (list, one-tap Disponible / Reservado / Vendido with undo, price, box, papers, specs for editors,
history, Publicar). Content, photos, leads and users are still "en construcción".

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
