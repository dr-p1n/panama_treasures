# Runbook: release `staging` to `main` (production)

Gates used in the v27 and v28 releases, written down 2026-11-20. Terse on purpose. Julio says when to release; each step marked **OK** waits for his yes on that exact statement (an OK for one rollout does not carry to the next).

Production: public site = Pages project `panamatreasures-ecommerce` (Dario's account `33dbf148af67da679f786bb131f21914`), deployed by `deploy.yml` on push to `main`. Admin = Worker `pt-admin` (same account), deployed by hand. D1 = `pt-inventory` `ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1`. Tools: `npx --yes wrangler@4.69.0`, `CI=1`, pin `CLOUDFLARE_ACCOUNT_ID`.

## 1. Pre-flight (read-only, touches nothing)

```bash
git fetch origin
git log origin/main..origin/staging --oneline          # what would ship
git diff --stat origin/main...origin/staging           # by file; read every file
git show origin/staging:src/data/campaigns.json        # must be []  (or only slugs in the allow-list, see 5)
cat .github/release-allowed-campaigns.txt              # empty today
gh pr checks <n>                                       # after step 2: all green, or say why one is red
CI=1 npx --yes wrangler@4.69.0 d1 migrations list DB --remote --config wrangler.d1.toml   # production: "No migrations to apply"
```

Stop and tell Julio if: `campaigns.json` is not `[]`; the diff holds a file nobody expected (the large catalog PDFs/photos, `.env`, secrets); a migration is pending; a check is red (name it even when it is the known-noisy dev "Cloudflare Pages" check: see memory `dev-pages-project-main-builds-fail`).

A pending migration is a separate **OK**: apply on the real D1 first, then deploy the code that needs it (the admin joins tables the migration creates).

## 2. Open the PR

`staging` to `main`, merge commit (not squash, so history stays), **no auto-merge**. Title "Release: <what ships>"; body lists the PRs and the files by area. Julio's OK before the merge. Checks that run on this PR: `Release gate (PRs to main)` (campaigns check + staging-never-reaches-main guard), `Admin Worker tests`, and the dev preview "Cloudflare Pages".

Branch protection is not available on this private free-plan repo (the API answers 403). A red check turns the PR red but does not block the merge button: the human gate is "no merge on red without saying so".

## 3. Public site (automatic after the merge)

`deploy.yml` runs on the push to `main` (it ignores changes under `admin/`). Watch it: `gh run list --workflow deploy.yml --limit 1`, then `gh run watch <id>`.

Verify live (curl, read-only):

```bash
for p in / /catalog /precious-metals /compro-oro-panama /sitemap.xml /llms.txt; do printf '%s ' "$p"; curl -s -o /dev/null -w '%{http_code}\n' "https://panamatreasures.com$p"; done
curl -s -o /dev/null -w '/sold %{http_code}\n' https://panamatreasures.com/sold      # 404 while nothing is sold
curl -s https://panamatreasures.com/sitemap.xml | grep -c '<loc>'                    # compare with the previous count
```

Pick the live CSS file from the home page and count tokens: `d2b787` present, `a88460` present, `d4af37` **zero**. Spot-check one piece page and the campaign route (404 while `campaigns.json` is `[]`). The site answers on the apex `panamatreasures.com` (`www` is a 301 to it).

## 4. Admin Worker (only if `admin/` or `migrations/` changed)

From a checkout of the **merged `main`**, never a feature branch:

```bash
git fetch origin && git checkout --detach origin/main
cd admin
CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 npx --yes wrangler@4.69.0 deploy --dry-run
```

The dry run must list bindings **DB (pt-inventory), PHOTOS (pt-photos), ASSETS, ADMIN_HOST** and nothing else (no `AI`). Show Julio the output. **OK** for the deploy:

```bash
CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 CI=1 npx --yes wrangler@4.69.0 deploy
curl -sI https://admin.panamatreasures.com/            # 302 to the Access login (never 200)
CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 npx --yes wrangler@4.69.0 deployments list
```

Write down in the hand-off: the **new version id** and the **rollback target** (the version that was active before). Secrets survive a deploy (`ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `GITHUB_DISPATCH_TOKEN`); check names only with `wrangler secret list`.

## 5. Publicar once, then read the run

After the deploys: press Publicar in the admin (or Actions, "Publish inventory (D1 to site)", branch `main`). Read the run in Actions: self-test green, "Campaigns check (production only)" green, exports counted, either "Snapshot unchanged" or a bot commit, "Record the publish in D1" green. The admin then says "El sitio está al día".

**Campaigns.** Production carries no campaign unless its slug is in `.github/release-allowed-campaigns.txt`. Launching one = a PR (against `staging`, then released) that adds the slug; Julio approves it. The check runs in two places: on the PR to `main` (`release-gate.yml`) and inside Publicar on `main` (before its commit, because Publicar commits to `main` with the bot and no PR). If a `ready` campaign in D1 is not listed, Publicar on `main` stops with the slug named; set it to draft in the admin or add it to the list through the PR. It does not run on `staging` (test campaigns such as Calibre 102 live there).

**Jewelry and gems (second catalog).** Production carries no jewelry piece unless `.github/release-allowed-jewelry.txt` has the line `public`. It is one switch, not a list: while it is absent, `src/data/jewelry.json` must be `[]` (no piece of any status). The first piece loaded in the admin therefore cannot open `/jewelry` by accident: the PR to `main` goes red (`release-gate.yml`) and Publicar on `main` stops before its commit (`publish-inventory.yml`), naming the file. Opening the catalog = a PR (against `staging`, then released) that adds the line `public`, with real pieces and photos loaded; Julio approves it. Staging is not gated. Before opening: migrations 0013 and 0014 on the real D1, the admin deploy, and a look at `/jewelry` on staging.

## 6. What needs its own OK, and what never happens

Own **OK**, on the exact statement: any deploy (admin Worker), any migration on the real D1, DNS changes, Cloudflare Access changes, any delete on production data, merging `staging` to `main`.

Never: secrets pasted or asked for in chat; WAF or other security settings changed by the assistant (it gives steps and verifies); edits to `enquiries` rows; a deploy from a feature branch; reusing an old OK for a new rollout; invented prices, terms or discounts.

## 7. Rollback

- Admin: `cd admin && CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 CI=1 npx --yes wrangler@4.69.0 rollback <version-id>` (needs OK). D1 migrations are additive and stay.
- Public site: `git revert -m 1 <merge-commit>` on a branch, PR to `staging`, release again; `deploy.yml` redeploys. Faster: in Dario's Cloudflare dashboard, Pages project `panamatreasures-ecommerce`, promote the previous deployment (Julio or Dario).
- A bad Publicar commit: `git revert <bot-commit>` the same way, then Publicar again once D1 is fixed.
