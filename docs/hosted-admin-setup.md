# Hosted admin — Phase 1 production setup

Phase 1 code is live at `/admin` on this branch: a read-only catalog view, gated by Cloudflare Access. It **fails closed** — until the two env vars below are set in production, `/admin` returns a plain 403, not an open page. Locally (`npm run dev`), it's open with no login, same trust model as the existing `npm run admin` local tool.

**Note on structure**: [docs/hosted-admin-plan.md](hosted-admin-plan.md) originally called for a separate `admin.panamatreasures.com` Pages project. This build instead adds `/admin/*` routes to the existing site — same result (Access-gated, same deploy pipeline), but Access gates a *path* on the existing hostname instead of a new subdomain, so you don't need to stand up a second Pages project or DNS record. A subdomain is still possible later if you want it; that's a routing change, not a rebuild.

**No DNS changes are needed for any of this.** `panamatreasures.com` is already correctly bound to the `panamatreasures-ecommerce` Pages project — confirmed working. Cloudflare Access gates the app at the HTTP layer (via the Access application in step 1 below), not via DNS/CNAME records. Editing DNS records for this is unnecessary and risky — it's what caused the CNAME Cross-User Banned / 522 downtime on 2026-09-14/15. Everything below only touches Zero Trust → Access and Pages → Environment variables, nothing in the DNS tab.

## Steps (Cloudflare dashboard, under the account that owns the `panamatreasures-ecommerce` Pages project)

### 1. Create the Access application

Zero Trust → Access → Applications → Add an application → **Self-hosted**.

- Application domain: `panamatreasures.com` with path `/admin*`
- Session duration: 24h (default is fine)
- Identity provider: Google (or whatever you already use for Zero Trust login)

### 2. Add the policy

- Policy name: anything, e.g. "Panama Treasures admins"
- Action: Allow
- Include rule: Emails — `julioernestolv@gmail.com`, `Darioberbeyc@panamatreasures.com` (adjust to whoever should have access)

### 3. Copy two values into Cloudflare Pages env vars

After saving the application, its overview page shows:
- **Application Audience (AUD) Tag** — a long hex string
- Your **team domain** — looks like `<your-team-name>.cloudflareaccess.com`

Cloudflare Pages project → Settings → Environment variables → Production → add:
- `CF_ACCESS_TEAM_DOMAIN` = `<your-team-name>.cloudflareaccess.com`
- `CF_ACCESS_AUD` = `<the AUD tag>`

### 4. Redeploy

Push to `main` (or re-run the existing deploy) so the new env vars take effect.

## Verifying it worked

- Visit `https://panamatreasures.com/admin` logged out (or in a private window) → should bounce to Google sign-in.
- Sign in with an allowlisted email → should land on the admin catalog grid.
- Sign in with a non-allowlisted email → Access itself should block it before it reaches the app.

## What's next (Phase 2)

Data edits (price/status/box+papers) with a staging-branch preview before "Promote to live" — needs a `GITHUB_TOKEN` (fine-grained PAT, `contents: write` on this repo only) added the same way as the Access vars above. Not built yet; this doc will get an update when it lands.
