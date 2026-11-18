# Runbook: branded staff login, and deploying the admin Worker (`pt-admin`)

Written 2026-11-18. Nothing here has been run against production by the assistant; every step that touches production waits for Julio.

## A. Deploy `pt-admin` to production (Dario's account `33dbf148af67da679f786bb131f21914`)

Preconditions, in order:
1. PR `staging -> main` is merged (Julio). The admin deploys from the merged `main`, never from a feature branch.
2. Migrations on the production D1 `pt-inventory` (`ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1`): `0007` and `0008` are applied (2026-11-18). **`0009_vip.sql` must be applied before this admin version goes live**: the Citas list joins `vip_invites`, so without 0009 the board errors.
   `wrangler d1 migrations list DB --remote --config <scratch.toml>` first, then `CI=1 ... migrations apply`.
3. Secrets exist on `pt-admin` (they survive a deploy): `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `OWNER_EMAILS`, `GITHUB_DISPATCH_TOKEN` (`wrangler secret list`, names only).

Deploy:
```bash
cd admin
CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 npx wrangler deploy --dry-run   # bindings must read: DB, PHOTOS, ASSETS, ADMIN_HOST (no AI)
CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 npx wrangler deploy
```
Dry run on 2026-11-18 (staging code = what `main` will hold): 15 asset files, 84.5 KiB; bindings DB (pt-inventory), PHOTOS (pt-photos), ASSETS, ADMIN_HOST. The leftover `AI` binding on the active version (`6df3ba28`) is dropped by this deploy; nothing uses it.

Verify: `wrangler deployments list` shows the new version; `curl -sI https://admin.panamatreasures.com/` answers an Access redirect/denial (not 200); sign in as an owner: tabs Inventario, Contenido, Campañas, Catálogo (en construcción), Citas, VIP.
Rollback: `wrangler rollback` to `6df3ba28` (the DB migrations are additive and stay).

## B. Branded staff login (Cloudflare Access: a dashboard setting, not code)

Staff sign in through the Access app `admin` (team `panamatreasures-staff`). Its login screen is branded in the Zero Trust dashboard (Julio or Dario, on **Dario's account**):
1. Zero Trust -> Settings -> Custom pages (the Access login page) -> customise: logo (the shop's seal, from the site header), header text ("Panama Treasures · Panel del equipo"), footer text, background colour (black `#0b0b0c`-ish; the admin palette is black / silver / white / grey, **no gold**: gold is for client-facing pages).
2. Same place: the "access denied" block page text, in Spanish ("Su correo no tiene acceso. Pida a un propietario que lo agregue.").
3. Zero Trust -> Settings -> Authentication: keep One-time PIN (e-mail code) as the login method; staff are admitted by editing the "Propietarios" policy by hand.
Menu names move around in the dashboard; I have not seen this account's dashboard, so treat the labels as a guide.
The page after login is the admin itself (already Spanish and silver). Clients never see Access: their entrance is the invitation link (see `admin/README.md`, "VIP").
