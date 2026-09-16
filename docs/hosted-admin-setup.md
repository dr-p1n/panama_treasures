# Hosted admin — Phase 1 production setup

`/admin` is a read-only catalog view gated by Cloudflare Access. It **fails closed**: until the two env vars below exist on the deployment, it returns 403. Locally (`npm run dev`) it's open with no login, same trust model as the LAN-only `npm run admin` tool.

**No DNS changes are needed, ever, for any of this.** Access gates traffic at the HTTP layer via an Access application — it does not use DNS records. Editing DNS for this is what caused the Error 1014 / 522 downtime on 2026-09-14/15. Everything below touches only Zero Trust → Access and Pages → Environment variables.

## Which hostname to gate

The Access application must be created in the Cloudflare account that **owns the hostname's zone**:

| Hostname | Zone lives on | Usable? |
|---|---|---|
| `panamatreasures.pages.dev` | `Panamatreasurestech@gmail.com` (the Pages project's own account) | ✅ yes — we control this |
| `panamatreasures.com` | `Darioberbeyc@panamatreasures.com`'s account | ⚠️ needs Zero Trust admin rights on that account |

Attempting `panamatreasures.com` from the Panamatreasurestech account fails with `access.api.error.invalid_request: domain does not belong to zone`. That is not a bug — Access can only gate zones on its own account.

**Current approach: gate `panamatreasures.pages.dev/admin*`.** Same app, same code, same data — only the URL differs. It needs no permissions from anyone else, and it's the reusable pattern for other DATRUM client projects, since every Pages project gets a `*.pages.dev` hostname on the account that owns it.

`panamatreasures.com/admin` stays locked (403, "not covered by the Access application") because Access doesn't gate that hostname — which is the correct fail-closed outcome, not a regression.

## Steps (account: `Panamatreasurestech@gmail.com`)

### 1. Create the Access application

Zero Trust → Access controls → Applications → Add an application → **Self-hosted and private** → destination type **Public DNS**.

- Domain: `panamatreasures.pages.dev` (leave the formatted dropdown — do NOT switch to custom input)
- Path: `admin*`
- Session duration: 24h

### 2. Add the policy

- Action: Allow
- Include → Emails: `julioernestolv@gmail.com`, `Darioberbeyc@panamatreasures.com`

### 3. Copy two values into Cloudflare Pages env vars

From the application's overview page:
- **Team domain** — `<team-name>.cloudflareaccess.com`
- **Application Audience (AUD) Tag** — long hex string

Pages project `panamatreasures-ecommerce` → Settings → Environment variables → **Production**:
- `CF_ACCESS_TEAM_DOMAIN` = `<team-name>.cloudflareaccess.com`
- `CF_ACCESS_AUD` = `<AUD tag>`

**These must be runtime variables on the Pages project, not GitHub Actions secrets.** This repo builds in GitHub Actions and ships via `wrangler pages deploy`, so Pages variables reach the app only as runtime bindings — `src/lib/access-auth.ts` reads them via `getRequestContext().env` for exactly this reason. A build-time-only value would never be seen.

### 4. Redeploy

Push to `main`, or Actions → "Deploy to Cloudflare Pages" → Run workflow. Pages variables are bound per-deployment: adding them does not affect deployments that already exist.

## Verifying it worked

Visit `https://panamatreasures.pages.dev/admin`:

| What you see | Meaning |
|---|---|
| Google/IdP login, then the catalog grid | Working |
| `...CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD are not set...` | Vars missing on this deployment, or set but not redeployed since (step 4) |
| `...no Cloudflare Access assertion...` | Vars are set and being read, but Access isn't gating this hostname — check the app's destination matches the hostname you're visiting |
| `...assertion failed verification...` | Vars are set but wrong — team domain or AUD doesn't match the Access app |

The three 403 messages are deliberately distinct so this is diagnosable without dashboard access.

## What's next (Phase 2)

Data edits with a staging-branch preview — see `docs/hosted-admin-phases-2-3-4.md`. Needs a `GITHUB_TOKEN` (fine-grained PAT, `contents: write` on this repo only) added the same way as the vars above.
