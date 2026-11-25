# Access portal template: a Worker behind Cloudflare Access

Written from the Verite repo (`dr-p1n/verite-sip-platform`) and the Panama Treasures (PT) setup of 19 Nov 2026. Each lesson says where it comes from: **[Verite]** = seen in that repo, **[PT]** = learned on Panama Treasures, **[Proposed]** = not done anywhere yet.

Placeholders: `<worker>` (e.g. `pt-admin`), `<admin-host>` (e.g. `admin.example.com`), `<team>` (the Zero Trust team name), `<ACCOUNT_ID>`. Never write secret values or personal e-mails in this file.

## 1. The idea in four lines

1. **Access proves WHO the person is.** It sits in front of the hostname and issues a signed token (`Cf-Access-Jwt-Assertion`).
2. **The Worker verifies that token itself** (RS256 signature against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, audience, issuer, expiry, e-mail). Being behind Access is never trusted on its own. [Verite: `src/lib/access.js`]
3. **The Worker decides WHAT the person may do** (owner / editor / sales table plus the `OWNER_EMAILS` secret). Access admitting an address gives nothing by itself; unknown address = 403 `not_authorized`. [Verite: `src/lib/roles.js`, `src/routes/admin.js`]
4. **Fail closed.** If `ACCESS_AUD` or `ACCESS_TEAM_DOMAIN` is empty in the running Worker, every request answers 503 `access_not_configured`. A missing secret can never open the admin. [Verite: `src/lib/access.js`, last line of `authenticate()`; test in `test/access.test.mjs`]

## 2. Secrets and variables

Secrets live **per Worker** (not per repo, not per account). A new Worker starts with none.

| Name | Kind | Where the value comes from | Used by |
|---|---|---|---|
| `ACCESS_AUD` | secret | Zero Trust → Access → Applications → your app → **Application Audience (AUD) Tag**. One per Access app: a second app (portal) has a different tag; recreating the app creates a new tag. | `authenticate()` |
| `ACCESS_TEAM_DOMAIN` | secret | Zero Trust → Settings → Custom pages / Team name → `<team>.cloudflareaccess.com`. The code strips `https://` and a trailing `/`, and rejects anything that is not a plain hostname (503 `access_misconfigured`). The team name cannot be renamed on the Free plan. | `authenticate()` |
| `OWNER_EMAILS` | secret | Comma-separated list of the owners' addresses. Owners that no screen can lower or remove, so the panel is never left without one. Set it BEFORE turning Access on. | `parseOwnerEmails()` |
| other secrets | secret | Per feature (mail, tokens, encryption keys). List them in a comment block of `wrangler.toml`, per Worker. | feature code |
| public values (hosts, origins, sender) | `[vars]` | Written in `wrangler.toml`. Safe to commit. | everywhere |

Rules:
- Secrets are never in `[vars]`, never in the repo, never in a chat. [Verite: all docs]
- Anything in `wrangler.toml` `[vars]` is rewritten at every deploy; secrets are not touched by a normal `wrangler deploy`. That is why the Access values are secrets. [Verite: structure; no `--keep-vars` is used anywhere]
- Commands (value is typed at the hidden prompt, never as an argument):

```bash
export CLOUDFLARE_ACCOUNT_ID=<ACCOUNT_ID>        # see lesson L9
npx --yes wrangler@<pinned> secret put ACCESS_AUD         --name <worker>
npx --yes wrangler@<pinned> secret put ACCESS_TEAM_DOMAIN --name <worker>
npx --yes wrangler@<pinned> secret put OWNER_EMAILS       --name <worker>
npx --yes wrangler@<pinned> secret list                   --name <worker>   # names only, no values
```

Use `--name <worker>` and not `--env`. [Verite: prompt-v15/v17 and the DATRUM CMS prompt say "always `--name`, never `--env`"; the older `wrangler.toml` and README still say `--env admin`, so the repo itself is inconsistent. The reason is not written down; the likely one is that `--name` cannot land on a different Worker than the one you typed.]

## 3. Order of operations (first deploy)

1. **`wrangler.toml`**: fixed `name = "<worker>"`, `workers_dev = true` (only if you need that hostname), `preview_urls = false`, bindings, `[vars]`. Add a comment block "Secrets of this Worker: …". If you use `[env.admin]`, give it its own `name` and repeat every binding and var (env blocks do not inherit them). [Verite]
2. **Decide the one place that deploys this Worker** (CI or one person's laptop) and write it in the README. In Verite it is `.github/workflows/deploy.yml` (`deploy --env admin`, same name every time). [Verite]
3. **Deploy once**, then confirm the Worker exists under the exact name:
   `npx --yes wrangler@<pinned> deployments list --name <worker>`
4. **Create the Access application** (section 4). Destination = every hostname the Worker answers on.
5. **Set the three secrets** (section 2), starting with `OWNER_EMAILS`.
6. **Run the post-deploy checklist** (section 5).
7. **Customise the login page** (section 4, last part). Do it last: it is cosmetic.

## 4. Cloudflare Access setup

1. Zero Trust → Access → Applications → **Add an application → Self-hosted**.
2. Name: say what and where, e.g. `Admin · <Brand>`. Staging gets its own app and name.
3. **Destination**: the custom hostname (`<admin-host>`) AND the `<worker>.<subdomain>.workers.dev` hostname if `workers_dev = true`. For a workers.dev hostname the shortcut is Worker → Settings → Domains & Routes → Cloudflare Access. [Verite uses the shortcut]. A hostname that is not covered is public (the Worker still answers 401 without a token, but do not rely on that).
4. **Login methods**: One-time PIN only. No other identity provider unless the team has asked for one.
5. **Allow policy**:
   - Include = **Emails** (a list of exact addresses, or "Emails ending in" for a domain you control). **Never** Include = "Login Methods: One-time PIN" or "Everyone": that admits anyone with an inbox. [PT]
   - Owners and restricted staff: Access only answers "may this person reach the Worker". The finer split (owner / editor / sales) lives in the Worker. Verite uses ONE Allow policy with the team's addresses, and the table decides the rest. [Verite] If you want restricted staff to need stronger proof, make a second Allow policy with its own MFA setting. [PT]
   - **MFA is per policy.** "Override global MFA settings" must be either "Disable MFA for this policy" or a customised MFA with at least one allowed method. Customised with no allowed method gives "No authentication methods set up" and a login loop. [PT] Verite does not record any MFA setting.
6. Copy the **AUD tag** (Overview) and the team domain; set the secrets (section 2).
7. **Exception worth knowing: a client portal.** Verite's portal Worker has its own Access app that lets anyone sign in with a one-time code. That is safe ONLY because the Worker then admits an address into a project only if it is an active contact of that project and answers 404 otherwise (`portal_contacts`). Never copy that policy to an admin. [Verite: `README.md` "Client portal"]
8. **Login page** (Zero Trust → Settings → Custom pages → Access login page; a block page does not exist for Access, only for Gateway):
   - Organization name, background colour, header text, footer text.
   - **The card is white**, so the logo must be dark. [PT]
   - The logo is a **URL** (the Free plan does not take a file). It must be public and served without `Cross-Origin-Resource-Policy: same-origin`. On Pages, add a path-specific override in `_headers`: `/path/to/logo.svg` then `! Cross-Origin-Resource-Policy`. [PT] (Verite sets no CORP header at all, only `Cross-Origin-Opener-Policy`, so its logo URL on the public Worker is loadable.)
   - On the Free plan you cannot change the blue button, the `cloudflareaccess.com` domain or the sender of the code e-mail. A custom login needs your own mail (Resend) and is a separate project. [Verite]
   - Open item in Verite: the branded login was applied in the dashboard and did NOT persist (the default page kept being served). Cause not found as of 18 Nov. After you press Save, reload the login URL in a private window to see that it stuck. [Verite]

## 5. Post-deploy checklist

Run it after EVERY deploy that creates or recreates a Worker, after renaming a Worker, after recreating an Access app, and after moving to another account.

```bash
export CLOUDFLARE_ACCOUNT_ID=<ACCOUNT_ID>
W=<worker>; H=<admin-host>
npx --yes wrangler@<pinned> deployments list --name $W          # exists; more than one entry if it was updated, not recreated
npx --yes wrangler@<pinned> secret list --name $W               # must show ACCESS_AUD, ACCESS_TEAM_DOMAIN, OWNER_EMAILS and the rest
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://$H/admin/        # expect 302 to <team>.cloudflareaccess.com
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://<worker>.<subdomain>.workers.dev/admin/   # same
```

Reading the results:

| What you see | Meaning |
|---|---|
| `secret list` is `[]` | The Worker has no secrets: new Worker, or secrets were put on another Worker/account. Redo section 2. |
| 503 `access_not_configured` after you signed in through Access | `ACCESS_AUD` or `ACCESS_TEAM_DOMAIN` is empty in the running Worker (the request reached it, so Access is in front). Run `secret list`; redo section 2. [PT, 19 Nov 2026] |
| 503 `access_not_configured` to a plain `curl` with no session | Same empty secret, AND the hostname is not behind Access: with Access in front a plain request gets a 302 before the Worker runs. Fix both. [Verite] |
| 302 to the Access login, but after sign-in 403 `access_denied:aud` | `ACCESS_AUD` belongs to another app (or the app was recreated). |
| 403 `access_denied:iss` | `ACCESS_TEAM_DOMAIN` is not the team that signed the token. |
| 503 `access_misconfigured` | `ACCESS_TEAM_DOMAIN` is not a plain hostname. |
| 503 `access_unavailable` | The Worker could not fetch the team's certs (network, wrong team). |
| Access admits the person, Worker says 403 `not_authorized` | The address is not in `OWNER_EMAILS` or the users table. Working as designed. |
| "No authentication methods set up" and a loop | MFA override on the policy (section 4, step 5). |

Then, by hand: sign in as an owner (panel loads), sign in with an address that is not on the list (Access refuses), and open the version-preview URL of the Worker (it must not answer; that is why `preview_urls = false`).

## 6. Lessons

| # | Lesson | Source |
|---|---|---|
| L1 | A policy's Include is **Emails**, never "Login Methods = One-time PIN" (admits anyone with an inbox). The only legitimate "anyone" is a portal whose Worker does its own per-project allow-list. | [PT]; Verite agrees for the admin, and its portal is the documented exception |
| L2 | MFA is per policy. Set the override to "Disable MFA for this policy" or to a customised MFA with at least one allowed method. | [PT]; not recorded in Verite |
| L3 | The Access login card is white: use a dark logo. Custom pages has no Access block page. | [PT]; Verite's branded login never persisted, so it has no evidence either way |
| L4 | The logo URL must be public and not sent with `Cross-Origin-Resource-Policy: same-origin`. | [PT]; consistent with Verite, which sets no CORP |
| L5 | Secrets live per Worker. Run `secret list` after any deploy that creates or recreates the Worker. | [PT]; Verite says "its secrets go to that Worker only" but has no checklist |
| L6 | Verify the token in the Worker, fail closed, and keep the authorisation table in the Worker. Test the failing cases. | [Verite] `test/access.test.mjs` |
| L7 | Version-preview URLs (`<hash>-<worker>.workers.dev`) sit outside the Access app. Set `preview_urls = false` on every Worker behind Access. | [Verite] commit `54b3c7d` |
| L8 | `[env.*]` blocks do not inherit bindings or vars. A staging block must not reuse production's D1 id. Each Access app has its own AUD. | [Verite] `prompt-staging.md` |
| L9 | With more than one Cloudflare account on the machine, wrangler in a script stops with "More than one account available". Always set `CLOUDFLARE_ACCOUNT_ID`, and check the account before any `secret put`, or the secret goes to a Worker with the same name in another account. | observed 19 Nov 2026 |
| L10 | One deploy source per Worker. In Verite `npm run deploy` only deploys the base Worker; admin and portal are deployed only by CI. If CI does not deploy a Worker, say who does. | [Verite] `deploy.yml`, `package.json` |
| L11 | Set `OWNER_EMAILS` before turning Access on, and keep a copy of any encryption key (`PORTAL_KEY`) in the password manager: if it is lost, the encrypted texts cannot be recovered. | [Verite] |
| L12 | Do not rename the Zero Trust team once secrets use it. Free plan cannot change the login's domain, button or sender. | [Verite] |
| L13 | A smoke test that always fails teaches the team to ignore it. Make post-deploy checks green or remove them. | [Verite] open item |
| L14 | Reading a Worker's history tells you whether it was updated or is new: `deployments list` with a single recent entry (source Upload) plus `secret list` = `[]` means a new Worker, and every secret is missing. Nothing to roll back to; re-put the secrets. The two that open the panel are `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`; owners are still admitted through active user rows until `OWNER_EMAILS` is restored. | [PT] 19 Nov 2026 |
| L15 | **Changing `name` in `wrangler.toml` does not rename a Worker: the next deploy creates a NEW Worker** with no secrets and no history, and the custom domain moves to it. The old Worker keeps its secrets but they cannot be read back (secrets are write-only), so they have to be typed again on the new one. Pick the name once; if you must change it, write the `secret put` steps into the rename plan and run the post-deploy checklist (section 5). Delete the old Worker only after the new one works, and only on the owner's say-so. | [PT] 19 Nov 2026 |

## 7. Proposed hardening (not in Verite today)

- A `/healthz` route that answers 200 `ok` only when `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN` and `OWNER_EMAILS` are non-empty, and 503 otherwise, without printing any value. Access must let it through (Bypass policy for that one path), or call it from CI with a service token and let the Worker accept service tokens only on that path.
- A CI step after each deploy that runs `wrangler secret list --name <worker>` with a read-only API token and fails if one of the three names is missing.
- The `curl` check above in CI: fail unless the answer is a 302 to `cloudflareaccess.com`.
- A unit test that the 503 page names the missing variable (name only) so the cause is visible in the logs. Today `access_not_configured` does not say which one is empty.
