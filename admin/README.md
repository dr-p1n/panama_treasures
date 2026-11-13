# pt-admin

The Panama Treasures admin: one Cloudflare Worker at `admin.panamatreasures.com`, vanilla JS, no build,
no npm runtime dependencies (`wrangler` is the only tool). It is a separate deployment from the Next site
on Pages and never touches it. Same D1 (`pt-inventory`); migrations stay in the repo's root `migrations/`.

Status: **Step 1 (skeleton)**. Access verification, roles, headers, shell. Nothing is editable yet.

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
