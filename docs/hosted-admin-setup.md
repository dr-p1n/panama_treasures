# Hosted admin — production setup

`/admin` is the client-facing catalog editor, gated by Cloudflare Access. It **fails closed**: until the two env vars below exist on the deployment, it returns 403. Locally (`npm run dev`) it's open with no login, same trust model as the LAN-only `npm run admin` tool.

**No DNS changes are needed, ever, for any of this.** Access gates traffic at the HTTP layer via an Access application — it does not use DNS records. Editing DNS for this is what caused the Error 1014 / 522 downtime on 2026-09-14/15. Everything below touches only Zero Trust → Access and Pages → Environment variables.

## Which hostname to gate

An Access application can only gate a hostname whose zone sits on the **same Cloudflare account** as the application. Getting this wrong produces `access.api.error.invalid_request: domain does not belong to zone` at creation time, or — worse — an app that creates cleanly but never gates the traffic you care about.

The relevant topology:

| Thing | Account | Notes |
|---|---|---|
| Zone `panamatreasures.com` | `33dbf148af67da679f786bb131f21914` (Darioberbeyc@panamatreasures.com) | |
| Pages project `panamatreasures-ecommerce` | `33dbf148…` — **same account** | **Production.** CI deploys here (`package.json` → `pages:deploy`) |
| Pages project `panamatreasures` (`panamatreasures.pages.dev`) | Panamatreasurestech@gmail.com | Older, different account, **not production** |

Because the production Pages project and the `panamatreasures.com` zone are on the *same* account, there is no cross-account problem to work around: the Access app, the hostname and the Pages environment variables all live together on account `33dbf148…`.

**Gate `panamatreasures.com/admin*` on account `33dbf148…`.**

> **Correction to earlier revisions of this doc.** This file previously said to gate `panamatreasures.pages.dev` from the Panamatreasurestech account, on the belief that the Pages project lived there. It does not — that project is a stale, non-production deployment on a different account. Following the old instructions produces an Access app whose AUD never matches traffic to the live site, so `/admin` keeps returning the `no-assertion` or `invalid-assertion` 403 no matter how many times the vars are set and redeployed.

`panamatreasures-ecommerce.pages.dev/admin*` can be gated the same way from the same account, and is worth adding as a second application if you want an admin URL that survives a DNS change. Both can coexist; each Access application has its own AUD, and `CF_ACCESS_AUD` holds exactly one — so if you create both, the deployment's env var decides which hostname's assertions verify.

## Steps (account: `33dbf148af67da679f786bb131f21914`)

### 1. Create the Access application

Zero Trust → Access controls → Applications → Add an application → **Self-hosted and private** → destination type **Public DNS**.

- Domain: `panamatreasures.com`
- Path: `admin*`
- Session duration: 24h

### 2. Add the policy

- Action: Allow
- Include → Emails: `julioernestolv@gmail.com`, `Darioberbeyc@panamatreasures.com`

This policy is the commercial gate as well as the security gate: Panama Treasures' own address goes on it when they buy, not before.

### 3. Copy two values into Cloudflare Pages env vars

From the application's overview page:
- **Team domain** — `<team-name>.cloudflareaccess.com`
- **Application Audience (AUD) Tag** — long hex string

Pages project `panamatreasures-ecommerce` → Settings → Environment variables → **Production**:
- `CF_ACCESS_TEAM_DOMAIN` = `<team-name>.cloudflareaccess.com`
- `CF_ACCESS_AUD` = `<AUD tag>`

**These must be runtime variables on the Pages project, not GitHub Actions secrets.** This repo builds in GitHub Actions and ships via `wrangler pages deploy`, so Pages variables reach the app only as runtime bindings — `src/lib/runtime-env.ts` reads them via `getRequestContext().env` for exactly this reason. A build-time-only value would never be seen.

### 4. Redeploy

Push to `main`, or Actions → "Deploy to Cloudflare Pages" → Run workflow. Pages variables are bound per-deployment: adding them does not affect deployments that already exist.

## Verifying it worked

Visit `https://panamatreasures.com/admin`:

| What you see | Meaning |
|---|---|
| Google/IdP login, then the editable catalog | Working |
| `...CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD are not set...` | Vars missing on this deployment, or set but not redeployed since (step 4) |
| `...no Cloudflare Access assertion...` | Vars are set and being read, but Access isn't gating this hostname — check the app's destination matches the hostname you're visiting |
| `...assertion failed verification...` | Vars are set but wrong — team domain or AUD doesn't match the Access app |

The three 403 messages are deliberately distinct so this is diagnosable without dashboard access.

## Phase 2 — catalog editing (built; needs one more variable)

Editing price / status / box / papers is implemented and tested, but stays disabled until a third Pages variable exists. Without it `/admin` still loads and still lists the catalog; the banner reads *"Catalog editing is not configured: GITHUB_TOKEN is not set…"* and every save returns 503. That is the intended fail-closed behaviour, not a bug.

### Create the token

GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → Generate new token.

- Repository access: **Only select repositories** → `dr-p1n/panama_treasures`
- Permissions → Repository permissions → **Contents: Read and write**
- Nothing else. The admin writes two files and merges one branch; no broader scope is used, and a classic (non-fine-grained) token should not be substituted.
- Expiry: set a real one and diarise the rotation — an expired token surfaces as a 401 from GitHub on save.

### Add it to Pages

Pages project `panamatreasures-ecommerce` → Settings → Environment variables → **Production**:
- `GITHUB_TOKEN` = the token value (use the **Encrypt** option — it is a secret)

Then redeploy, same as step 4 above: variables bind per deployment.

### Optional variables

Defaults are correct for this repo; they exist so the same admin can be redeployed for another DATRUM client without a code change.

| Variable | Default | Purpose |
|---|---|---|
| `GITHUB_REPO` | `dr-p1n/panama_treasures` | `owner/repo` the admin commits to |
| `CATALOG_STAGING_BRANCH` | `catalog-staging` | Branch edits land on |
| `CATALOG_BASE_BRANCH` | `main` | Branch "Promote to live" merges into |
| `GITHUB_API_BASE` | `https://api.github.com` | For GitHub Enterprise, or the mock server used by the tests |

### How an edit reaches the site

1. A save commits one cell of the catalog CSV, or one key of `scripts/_status-overrides.json`, to `catalog-staging`.
2. `.github/workflows/regenerate-catalog.yml` reruns `scripts/import-catalog-csv.py` on that branch and commits the regenerated `src/data/watches.ts` / `watches.json` back. The edge runtime cannot run the Python importer, which is why this step is a workflow.
3. "Promote to live" merges `catalog-staging` into `main`, which triggers the normal deploy workflow.

Nothing an admin does reaches the live site until step 3, and every step is an ordinary commit — the audit trail is just `git log`.

### Which CSV is live

`scripts/_catalog-source.json` declares the one CSV the catalog is generated from. The importer, the local `npm run admin` tool and the hosted admin all read it. **When a new monthly catalog arrives, change it there and nowhere else**, then confirm with:

```
python3 scripts/import-catalog-csv.py && git diff --stat src/data
```

When those three pointers drifted apart, rerunning the importer silently dropped every listing whose photo filename the stale CSV could no longer produce — 40 of 77 pieces. The diff above is the check that catches it.

### Staging preview (optional)

Cloudflare Pages can build `catalog-staging` to a preview URL, letting an edit be seen before promoting. That is a dashboard setting on the Pages project (Settings → Builds & deployments → preview branches), not code. Without it the flow still works; you just promote without a visual preview.

## `/portal` — the internal demo, and why it is not gated

`/portal` is a sales/demo surface, not part of the product: it runs the real
admin component (`src/app/admin/AdminCatalog.tsx`) against an in-memory store,
plus mock-ups of the reporting, photo and audit-log phases. It exists so the
panel can be shown before the Access application is created — gating it would
make it 403 exactly like `/admin` does today, which is the problem it was built
to work around.

What keeps it safe to leave open:

- No write path. Every "save", "promote", "undo" and photo commit is browser
  state that dies with the tab; nothing calls `/admin/api/*` or GitHub.
- No real data beyond the public catalog. The enquiry figures are generated
  (`src/app/portal/enquiries.ts`) and labelled as generated on the page.
- Unlisted: nothing links to it, `robots.ts` disallows `/portal/`, and the route
  sets `robots: { index: false, follow: false }`.

If it ever needs to be closed off, add `/portal/:path*` to the matcher in
`src/middleware.ts` — but only after the Access application exists, or it will
fail closed and the demo goes with it.
