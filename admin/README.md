# pt-admin

The Panama Treasures admin: one Cloudflare Worker at `admin.panamatreasures.com`, vanilla JS, no build,
no npm runtime dependencies (`wrangler` is the only tool). It is a separate deployment from the Next site
on Pages and never touches it. Same D1 (`pt-inventory`); migrations stay in the repo's root `migrations/`.

Status: **Steps 1 to 3 built; deployed to production on 2026-11-13** (see Environments for what was and was not verified).
Access verification, roles, headers, shell, and the inventory
editor (list, one-tap Disponible / Reservado / Vendido with undo, price, box, papers, specs for editors,
history, Publicar) and the content editor (Contenido: FAQs, About commitments, what the counter buys, buying steps,
articles, Spanish and English side by side). Photos and "Nueva pieza" live in Inventario (see below); the Catálogo tab only points there. There is no Usuarios screen: people are added through `admin_users` and `OWNER_EMAILS`.

## Environments

| | Production | Testing / staging |
|---|---|---|
| Git branch | `main` (a push deploys the public site) | `staging`; `feat/*` branches start from it and PR into it |
| Cloudflare account | Dario's `33dbf148af67da679f786bb131f21914` | dev account `183b9a43d519556ac6cf31da8f58da77` (`panamatreasurestech@gmail.com`) |
| D1 | `pt-inventory` `ddbd4549-c83d-4bd2-98d0-f0bbd1ff0ec1` (an empty `pt_admin` `5087bc63…` is unused) | `pt-inventory-staging` `58371380-aa62-42c1-b906-65d060d78ac4` (created 2026-11-16: migrations 0001 to 0007, 70 pieces, 26 content records, 0 users; **0007 applied 2026-11-16**, read back: 7 migrations, counts unchanged). An empty `pt_admin` `ff4c49fc…` and `panama-treasures-enquiries` `4564ff83…` also exist; do not reuse without Julio |
| R2 | `pt-photos`, served at `media.panamatreasures.com` | not enabled |
| Admin | Worker `pt-admin` at `https://admin.panamatreasures.com`, behind Access (team `panamatreasures-staff`, app `admin`) | the static demo Workers on workers.dev (assets only, no D1) |
| Public site | Pages project `panamatreasures-ecommerce` | a Pages project `panamatreasures` builds PR previews |
| Publish workflow | runs on `main`, token `CLOUDFLARE_API_TOKEN`, variable `D1_DATABASE_ID` | runs with `--ref staging`; needs `STAGING_CLOUDFLARE_ACCOUNT_ID` and `STAGING_D1_DATABASE_ID` (both set as repo variables 2026-11-16) and the secret `STAGING_CLOUDFLARE_API_TOKEN` (set; a real staging publish ran 2026-11-16) |

Rules: one D1 and one token per environment; a staging token must not be able to touch production; never run `wrangler deploy` for a
production resource from a feature branch without Julio's word; pin `CLOUDFLARE_ACCOUNT_ID` (or `account_id`) on every command, because
the wrangler login sees both accounts.

**Verified on production, 2026-11-13:** migrations 0001 to 0005 applied; seeds read back (70 pieces `pt-001`..`pt-070`, 26 content records,
no admin users); Access redirects every unauthenticated request (shell, API, asset) to the team login and the redirect carries the AUD in
the secret; a real sign-in from a phone as owner shows the Spanish shell and all 70 pieces; the media domain is connected with minimum TLS 1.2.
**Not verified yet:** saving an edit and its history on the real D1, Contenido on real data, an editor or sales login, Publicar (no
`GITHUB_DISPATCH_TOKEN`), any `publish-inventory.yml` run on GitHub, the Pages `DB` binding (the enquiries log still no-ops). People
sign in with Cloudflare or a one-time PIN on the Access app (Dario's usual way); the Worker still needs an `OWNER_EMAILS` or `admin_users` entry.

## Inventory and publishing

- `GET /admin/api/inventory`, `GET|PATCH /admin/api/inventory/<id>`: watches only; ids and slugs are never editable.
  Sales may change status, price, box and papers; owner and editor also brand, model, reference, movement, case size.
  Every changed field writes an `item_events` row (who, when, old, new) and bumps `meta.last_change_at`, in one guarded
  batch: a concurrent edit makes the whole save a no-op (409), and `expectedUpdatedAt` catches a stale phone screen.
- **"On the site" badges** come from `meta.published_state`, which `scripts/record-publish-to-d1.py` writes at the end of
  every `publish-inventory.yml` run (slug -> status, price, box, papers of what the importer kept). A piece missing from it
  that passes every local rule is shown as "sin foto". Local rules (price under $50, switched-off brands, no model) are
  mirrored from the importer and a test fails if they drift.
- **Publicar** = `POST /admin/api/publish` dispatches `publish-inventory.yml` through the GitHub API. Needs the secret
  `GITHUB_DISPATCH_TOKEN` (fine-grained PAT, Actions: read & write on this repo, nothing else); without it the button is
  disabled and the API answers 503. One dispatch a minute. Optional vars: `GITHUB_REPO`, `GITHUB_WORKFLOW`, `GITHUB_REF`, `GITHUB_API_BASE`.
  With the site up to date the same dialog opens from a quiet **Publicar de nuevo** (a change in the publish job only takes effect on the next publish, and nothing in D1 changes to bring the main button back). The button is **Revisar y publicar**: it opens a dialog fed by `GET /admin/api/publish/preview` (read-only, same roles as Publicar), which compares D1
  with `meta.published_state` and lists new, sold, re-priced, otherwise changed, removed and left-out watches; nothing is sent until the person
  confirms. Jewelry, gems, page copy and campaigns have no snapshot, so the dialog only says they are published too. Tests: `publish.test.mjs`, `publish-format.test.mjs`.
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
npx --yes wrangler@4.69.0 dev --port 8788 --local-upstream localhost   # http://localhost:8788/admin/
curl -H 'X-Dev-Email: someone@x.com' localhost:8788/admin/api/me   # act as another user (needs an admin_users row)
npm test                                            # node --test, no dependencies
```

The dev bypass is ignored as soon as `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` are set. `--local-upstream localhost` is needed because the
`routes` line makes `wrangler dev` present requests as `admin.panamatreasures.com`, which the dev bypass (localhost only) refuses. Do not
add an `[ai]` binding to this file until the photo step: it is remote-only and makes `wrangler dev` need a Cloudflare session.

## Deploy

Done for production on 2026-11-13: `database_id` in `wrangler.toml`, the Access application for `admin.panamatreasures.com`, the
secrets `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`, `OWNER_EMAILS` (`wrangler secret put`, piped, never echoed), and the custom-domain `routes` line
on. Redeploy with `cd admin && CLOUDFLARE_ACCOUNT_ID=33dbf148af67da679f786bb131f21914 npx wrangler deploy`; it is a production change.

## Nombres de marcas (Relojes)

- **What it is:** how the public site spells each watch brand **and whether it is sold**, editable by owner and editor (Relojes > *Nombres de marcas*; `GET`/`PUT`/`DELETE /admin/api/brands`, area `brands` in `roles.js`; table `brand_names`, migration `0020_brand_names.sql` seeded with the importer's built-in `BRAND_DISPLAY`, and `0021_brand_enabled.sql` adding `enabled`). A piece's brand is looked up by its key (spaces collapsed, UPPER CASE) and shown with the saved spelling.
- **On/off switch ("Se vende en el sitio"):** a brand with `enabled = 0` is kept off the site by the importer and shown as "Fuera del sitio" in the panel. Migration 0021 switches off the five brands that used to be hard-coded (Bulova, Citizen, Edox, Tissot, Victorinox); turn any of them on from the panel, no deploy. `DEFAULT_EXCLUDED_BRANDS` (admin) and `EXCLUDED_BRANDS` (importer) are only the fallback when the table or column does not exist yet; a test pins that they match the migration.
- **The list completes itself from the inventory.** Every brand on a piece, or on an import row waiting in Por aprobar, appears as "Sin registrar" (title case, enabled) with its piece count, so Breguet or Vacheron show up the moment they are entered. Nothing needs registering for a brand to be sold: *Registrar* only fixes its spelling, and the switch can be used on an unregistered brand (it registers it). A brand that is not in the list is sold, in title case.
- **No price ceiling.** Only a price under $50 (almost always a typing error) is dropped, by the importer and flagged by the panel. Other reasons a piece stays off the site: a switched-off brand, no model, no real photo.
- **Publish:** `scripts/export-brand-names-from-d1.mjs` runs before the importer and writes `scripts/_brand-names.json` (the workflow commits it with the snapshot; a copy equal to the seed is committed so the file always exists). The importer reads it, else its built-in map. Without migration 0020 or 0021 the export is a no-op and the importer uses its built-in map and excluded list. A brand's URL page (`/watches/<brand>`) comes from the spelling, so changing a brand to a differently-kebabed name moves its page.
- **Order of deploy:** apply `0020` and `0021` to the D1 (staging first, then production), then deploy `pt-admin`, then Publicar. Disabling a brand removes its pieces from the site at the next Publicar (the publish preview lists them as removed). Tests: `admin/test/brands.test.mjs` (including the seed / built-in map / committed file drift check), `npm run test:brand-names`.

## Nueva pieza and watch photos (inventory)

- **Nueva pieza** (`POST /admin/api/inventory`, owner and editor; sales never; **an editor's piece goes to Por aprobar (202), only an owner's is created directly (201)**): brand, model and price required, the rest optional. The id is the next free `pt-NNN` and the sort order the next free position, both taken inside the insert; the slug is the importer's (`kebab(brand)-kebab(model)-kebab(reference)`) and the same brand, model and reference twice is a 409 (`slug_taken`), never an overwrite. One batch writes the item, its specs, a `created` event and `last_change_at`. A new piece reaches the site on the next **Publicar**, and **only once it has a photo**: the importer drops a piece without a real one (the card says "sin foto").
- **Four photos per watch (migration `0023_item_photos_more.sql`):** on top of the front and the back (below), a watch takes an optional **side view** ("Foto lateral") and an optional **detail** ("Foto de detalle"). Julio's rule: front and back are the required photos, side and detail are optional. The labels say "(obligatoria)" / "(opcional)"; only the front keeps a piece off the site when missing (a missing back is shown in the panel as "Falta subirla" and never takes a piece off the site, so the existing catalog is untouched). `?side=side` and `?side=detail` on the same upload routes store `watches/<slug>/side-<hash>.<ext>` / `detail-<hash>.<ext>` in `item_photos_side` / `item_photos_detail` (six `photo_side_*` / `photo_detail_*` columns on `catalog_drafts`, copied on approval; history fields `photo_side`, `photo_detail`). The publish job writes `catalog/<slug>.side.<ext>` and `.detail.<ext>`, and the importer appends the photos after the cover in this order: back, side, detail. **Order of deploy:** apply `0023` first, then deploy `pt-admin`. Tests: `inventory-new.test.mjs`, `drafts.test.mjs`, `drafts-all.test.mjs`, `npm run test:watch-photos` (G, H).
- **Front and back photos:** a watch has two optional-by-side pictures. The **front** is the cover (the card, the share image) and the only one the piece needs to be on the site; the **back** is optional and is the second picture of the piece's page (the gallery already shows every entry of `images`). Every picker says which side it is ("Foto de frente" / "Foto de atrás"), in the piece's panel, in Nueva pieza and in Por aprobar (Relojes and Todas), so two uploads can no longer land on the same slot. `?side=back` on the same upload routes (`PUT /admin/api/photos/<id>?side=back`, `PUT /admin/api/drafts/<id>/photo?side=back`; any other side is a 400 `invalid_side`) stores `watches/<slug>/back-<hash>.<ext>` and records it in `item_photos_back` (migration `0019_item_photo_back.sql`; the draft's copy is three `photo_back_*` columns on `catalog_drafts`, copied on approval). The history shows "Foto de atrás subida / reemplazada" (`photo_back`). Jewelry and gems keep their single photo. The publish job writes the back as `catalog/<slug>.back.<ext>` and the importer appends it after the front. **Order of deploy:** apply `0019` to the D1 first (additive; the publish job skips the backs while it is missing), then deploy `pt-admin` (it reads the new table). Tests: `inventory-new.test.mjs`, `drafts.test.mjs`, `inventory-delete.test.mjs`, `drafts-all.test.mjs` (`photoPath`), `npm run test:watch-photos` (E, F), `npm run test:d1-roundtrip` (F).
- **Photos** (`PUT /admin/api/photos/<id>`, raw body, owner and editor): JPG or PNG up to 6 MB (the importer reads those two headers only; WebP and AVIF are refused here, though campaigns still take them). Stored as `watches/<slug>/<hash>.<ext>` in R2 `pt-photos` and recorded in `item_photos` (migration `0010_item_photos.sql`, one photo per piece; a new upload replaces it and the event keeps the old key). The edit panel shows the uploaded photo, else the one the public site serves today (`img-src` now allows `https://panamatreasures.com` for that preview; `test/security.test.mjs` pins it).
- **Publish:** `scripts/fetch-watch-photos-from-d1.mjs` runs before the importer, downloads each uploaded photo from the media host, checks its type and content hash, writes `public/images/watches/catalog/<slug>.<ext>` and removes the other extension. A failed download or a missing table (0010 not applied) skips that piece and deletes nothing. The workflow commits `public/images/watches/catalog` with the snapshot. Gates: `admin/test/inventory-new.test.mjs`, `npm run test:watch-photos`.
- **Order of deploy:** apply `0010` to the D1 first (additive, the old admin keeps working), then deploy `pt-admin`.
- The **Catálogo** tab only points to Inventario; there is no separate photo screen.

## Resumen ("Qué necesita atención")
`GET /admin/api/summary` feeds it; `summary-format.js` turns it into rows, each a count and one button: pieces waiting for approval (the three queues added up; owners "Revisar y aprobar", others "Ver la lista"), appointments to confirm (`appointments.requested`: every kind still `requested`; owner and sales only), and, when something is unpublished, the same publish bar as Inventario ("Revisar y publicar"). Below: Inventario counts and the latest campaign (with its end date). The two "Sin conectar" blocks (visits, Quilate/Buril prospects) are gone, and so are `visits` and `prospects` in the API: no source, no block. Not yet: "consultas de Comparte tu pieza sin responder" (needs the `consulta_shares` read that comes with the Clientes panel). Tests: `summary.test.mjs`, `summary-format.test.mjs`. A fourth row, "consultas «Comparte tu pieza» sin responder" (`consultas.new`, only sent to roles that may open Consultas), leads to Clientes > Consultas with "Responder". **Palette:** stepped black/grey/white plus one dark gold (`--gold` `#b8923a`, Julio's decision on 30 Nov) used only on marks: the left edge of the attention rows, the active menu entry and its icon, the count badges and the focus ring. Never on body text or large fills; buttons stay light grey.

## Menu (five entries)
`public/admin/nav.js` groups the tab ids the API and `roles.js` already know into **Resumen, Inventario (Relojes | Joyas y gemas | Por aprobar), Clientes (Citas | VIP), Campañas (Campañas | Próximamente), Contenido**; the three approval queues are one "Por aprobar" view with a Relojes / Joyas / Gemas filter. A tab the role lacks is never drawn, and an entry left empty disappears (tested in `nav.test.mjs`). Old hashes (`#/drafts`, `#/gem-drafts`...) still work. Wide screen: side list; phone: a fixed bar at the bottom with badges (pending queue items on Inventario, appointments to answer on Clientes, from `/admin/api/summary`). The "Fotos" pointer tab is gone (photos change in Inventario > Editar). The tab icon is `/admin/favicon.svg`.

## Consultas ("Comparte tu pieza")
Clientes > **Consultas** reads `consulta_shares` (migration 0016): the people who shared a piece through `/consulta-digital` and ticked the consent box. **Owner and sales only** (`roles.js`: area `consultas`; an editor gets 403 on every method and no tab). `GET /admin/api/consultas` lists newest first with counts; `PATCH /admin/api/consultas/<id>` changes only the status (new, contacted, closed; who and when are stored in `handled_by`/`handled_at`, "new" clears them); `DELETE` removes one row on request (ARCO); `GET /admin/api/consultas/export` is a CSV for Excel (BOM, CRLF, formulas neutralised, Panama time). **Logging:** a download or a delete writes a Worker log line with who and how many/which id, never a name or contact. It is not in D1 (no events table for this table yet). The card says when an e-mail or the Sheet copy failed, because the consultation is saved either way. Tests: `consultas.test.mjs`.

## Por aprobar (the approval queue for new pieces)

- Migration `0011_catalog_drafts.sql` (`catalog_drafts`). **Not applied to any D1 yet.** Apply it before deploying this admin version: additive, so the previous version keeps working if the table exists first.
- **Eliminar pieza** (`DELETE /admin/api/inventory/<id>` with body `{ "confirm": "<id>" }`, **owner only**, pinned in `roles.js`): for a test or a mistake, so nobody needs Cloudflare. It deletes only a piece that is **Available, made in the panel (its `created` event is not the seed script's), not on the published snapshot (`meta.published_state`) and not in a campaign**; anything else is a 409 with a Spanish reason (`delete_original`, `delete_not_available`, `delete_published`, `delete_in_campaign`). One batch writes a `deleted` event (the history outlives the piece), raises `meta.item_seq_floor` and deletes the item (specs and photo row go with it); the piece's photo is removed from the media bucket. **The floor makes `pt-NNN` ids never reused**, also after deleting the highest one. Enquiries (`enquiries`) and the approval-queue row are left as they are. Tests: `admin/test/inventory-delete.test.mjs`.
- **Two steps into the catalog.** A new piece is *submitted* (a manual "Nueva pieza" from an editor, or a CSV / Excel import from an owner or an editor) and an owner *approves* it. Submitting writes only `catalog_drafts` (status `pending`); only approval writes `items`, `watch_specs`, `item_photos` and the `created` event. The publish job, the public site and every export read `items`, so a pending piece cannot reach any of them. This is the "staging database in front of the production one" for catalog data: a table in the same D1, not a second database, because a second database could not approve a row atomically. (The code-level `staging` environment with its own D1, above, is unrelated and unchanged.)
- **Who:** owner and editor submit; **only an owner approves or rejects** (`POST /admin/api/drafts/approve|reject`, owner in `roles.js`, a test pins it). An owner's manual "Nueva pieza" still goes straight in (an owner is the approver; a self-approval step would add nothing); an owner's import may tick "Aprobar al importar". Sales never touches it. An editor may withdraw their own pending piece (`DELETE /admin/api/drafts/<id>`); an owner any.
- **Rules:** a draft takes exactly the fields of "Nueva pieza" (`parseNewItem`), so brand, model and price are required and the slug is the importer's. One pending draft per slug (partial unique index), and a slug that is already a catalog piece is refused (`exists`, `pending_exists`, `duplicate_in_file`). Rows are independent: a bad row is reported with its row number and never blocks the others. Warnings (price under $50, switched-off brand) are shown, never blocking, and the owner sees them before approving.
- **Approving is atomic and race-safe:** one batch creates the piece (same insert as "Nueva pieza", so ids and sort order come from the same place), copies the draft's photo into `item_photos`, writes `created` (actor = approver) and `submitted_by` (actor = submitter) events, bumps `last_change_at` and closes the draft. The insert is guarded by "this draft is still pending", and success is read from this batch's own draft update, so two owners approving at once create one piece (`test/drafts.test.mjs`). A slug taken in the catalog while a draft waited leaves it pending with `slug_taken`.
- **File import** (`public/admin/import-parse.js`, runs in the browser; the Worker never sees the file): `.xlsx` (first sheet; a small zip + XML reader on `DecompressionStream`, no library, capped at 20 MB inflated) or CSV (BOM, quotes, `,` `;` or tab). Header row found automatically; Spanish or English names (Marca, Modelo, Referencia, Precio, Movimiento, Tamaño, Caja, Papeles, Estado), and the legacy catalog CSV's columns import as they are. Prices like `$1,200` / `1.200`, `Sí`/`No`, `Automático`/`Cuarzo` are understood. The screen first runs a dry run (`POST /admin/api/drafts?dry=1`, writes nothing) and shows which rows are ready and which are left out and why; then sends in parts of 300 rows (the server's cap; 512 KB JSON). Old `.xls` is refused with instructions. "Descargar plantilla" gives a starter CSV. A photo cannot come in a spreadsheet: add it per piece on the queue (`PUT /admin/api/drafts/<id>/photo`, JPG or PNG, 6 MB, stored as `watches/<slug>/<hash>.<ext>` and attached on approval) or after approval in Inventario.
- **Not built:** editing a pending draft in place (withdraw and resubmit), e-mail or push notification to the owner (the Resumen shows the count), bulk price or status updates of existing pieces by file (this is for new pieces only).
- Gates: `admin/test/drafts.test.mjs` (queue, roles, approval race, photo), `admin/test/import-parse.test.mjs` (CSV, a real byte-level `.xlsx`, zip bomb).

## Próximamente (what is coming up)

- Migration `0012_pipeline.sql` (`pipeline_items`). **Not applied to any D1 yet.** Additive: apply it before deploying this admin version.
- **One list, three sources.** Campaigns (read from `campaigns`; archived and ended ones left out), new catalogs waiting in Por aprobar (read from `catalog_drafts`, grouped by import file, hand-typed pieces together) and the team's own entries (`pipeline_items`: a video to publish, a catalog that is planned but not imported yet, anything else). Only the team's own entries can be changed here; campaigns are edited in Campañas and pieces are approved in Por aprobar.
- **Who:** owner and editor (`pipeline` in `roles.js`); sales never. `GET /admin/api/pipeline`, `POST`, `PATCH /<id>`, `DELETE /<id>`.
- **Rules:** kind (`video`, `catalog`, `other`) and a title of 2 to 120 characters are required; the link, if any, must be `https://`; the day is a real Panama calendar day (`YYYY-MM-DD`); status is `planned`, `ready` or `published`; unknown keys are refused. The server sends `today` (Panama, UTC-5) so the buckets (Esperan aprobación, En curso, Atrasado, Próximos 7 días, Próximos 30 días, Más adelante, Sin fecha, Publicado) never depend on the browser's clock (`public/admin/pipeline-format.js`).
- **Never public:** nothing in this table is exported, prerendered or read by the publish job. A delete is a hard delete (it is a to-do list, not catalog data) and writes no event.
- **Not built:** a "where it is published" field for videos (YouTube, social), reminders or notices, a calendar grid.
- Gate: `admin/test/pipeline.test.mjs`.

## Piezas vendidas (what "Vendido" does on the public site)

- Marking a piece **Vendido** and pressing Publicar moves it out of the collection, `/catalog`, the brand pages, the feed (`catalog.json`), campaigns and compare, and into a record: its own page stays up marked "Vendido" (structured data says `SoldOut`; **no price, no Offer to buy, no shipping or returns terms**) and it appears on `/sold`, grouped by brand, newest sale first, without prices.
- The month shown is the Panama day (UTC-5) the piece was marked Vendido (`items.sold_at`, exported as the `Vendido` column and `soldAt`).
- `/sold` does not exist, and the sitemap and footer do not mention it, while no piece is sold. **Reservado** pieces stay hidden (404), as before.
- To bring a piece back, mark it Disponible again: its page returns to a normal listing and it leaves `/sold`.
- Gate: `npm run test:sold-pieces` (also in the publish workflow's self-test).

## Campañas (seasonal landing pages)

- Migration `0006_campaigns.sql`: `campaigns`, `campaign_items`, `campaign_events`. Ids `cmp-001`, `cmp-002`... are never reused; slugs never change.
  **Applied to production on 2026-11-16** (staging too); apply it to any new D1 before its first publish: `publish-inventory.yml` now runs `scripts/export-campaigns-from-d1.mjs`, which fails if the table is missing.
- `GET|POST /admin/api/campaigns`, `GET|PATCH /admin/api/campaigns/<id>`, `PUT /admin/api/campaigns/<id>/items`. Owner and editor only; same guard,
  history and 409 rules as the rest. Dates are typed in Panama time (UTC-5, no DST); `phase` (upcoming / live / ended) is computed from them.
- Warnings never block: the shared copy lint, no window, no terms, no hero image, no pieces, a sold piece, a piece not on the site, a campaign price
  above the catalog price, and every previous price ("confirm it was a real price"). Nothing here invents a price, a date or a term.
- The publish job writes `src/data/campaigns.json` from `ready` campaigns only; one that still holds a `[[CONFIRM]]` is held back.
  `npm run test:campaigns-export` is the gate.
  **A piece marked Vendido is left out of the campaign export** (the page drops it at the next Publicar); its `campaign_items` row and price stay in D1, so setting it back to Disponible or Reservado brings it back. Reserved pieces stay, labelled. The export logs `Left out N sold piece(s)`.
- **The public page `/campaigns/<slug>`** (Next site, not this Worker): prerendered from `src/data/campaigns.json`, black and gold, ES/EN. The phase
  (upcoming / live / ended) is computed in the visitor's browser from the dates, so no second publish opens or closes it. Before the start the campaign
  price is not shown (a "from <date>" line instead), and a previous price appears only when the shop entered one. `CollectionPage` + `ItemList` of `Product`
  with `Offer` (`validFrom` / `priceValidUntil` only for a piece with a real campaign price, never `Review`), sitemap entry only while not ended. With no
  campaign at all it prerenders a placeholder slug `__none__` that answers 404 (without it the Pages build fails). Registration form: `POST
  /api/campaigns/register` (a Pages edge route using the `DB` binding), rules in `src/lib/campaign-logic.ts`: honeypot, 20 new registrations per campaign per
  minute counted inside the insert, a repeat number is a quiet success, no IP stored. The consent text is fixed in that file (v1, **needs the shop's
  read-through**). Gate: `npm run test:campaign-page`. The form needs migration `0007` on the D1 the Pages project is bound to.
- **Registration form** (migration `0007_campaign_forms.sql`, **applied to staging 2026-11-16, not yet to production**): the campaign screen has a "Formulario de registro"
  block (switch, optional e-mail and message, heading / button / thanks in ES and EN; the Ley 81 consent text is fixed in code, never edited here).
  Under it, **Registros**: status new / contacted / closed (who and when), CSV for Excel (`GET .../registrations.csv`, formulas neutralised, the
  download itself is logged), and delete for an ARCO cancellation. `GET .../registrations`, `PATCH|DELETE .../registrations/<n>`; owner and editor only.
  These actions do not bump the campaign's `updated_at` or `last_change_at` (nothing to publish), and their events carry the registration id and
  status, never a name, number or e-mail. Gate: `admin/test/registrations.test.mjs`. The public form and its endpoint are not built yet.
- **Staging test campaign `calibre-102` (`cmp-001`)**: created 2026-11-16 in the staging D1 only (status ready, Fri 2026-11-27 00:00 to Mon 2026-11-30 23:59 Panama time = 95.98 h, six real pieces, no campaign prices, test copy, form on with e-mail). It exists to test Publicar and the public page on `staging`. **It must never reach `main`:** a staging publish commits it to `src/data/campaigns.json`, so reset `staging` to `main` (or empty that file) before the `staging -> main` PR.
- **Campaign image**: the screen uploads the file (`PUT /admin/api/upload/campaigns/<id>`, raw body, owner and editor) to R2 `pt-photos` as
  `campaigns/<slug>/<hash>.<ext>`; the address fills the image field and nothing changes until "Guardar campaña". The type is decided by the file's first
  bytes (JPG, PNG, WebP, AVIF; SVG and GIF are refused), 6 MB cap, the same bytes are one object, an `image_uploaded` event records who. The admin CSP
  `img-src` now allows `https://media.panamatreasures.com` (and only that; `test/security.test.mjs` pins it, `public/_headers` mirrors it).
  Verified 2026-11-16 that `PHOTOS` -> `pt-photos` is bound on the active production version. An upload that is never saved leaves an unused object (no cleanup yet).
  Locally `wrangler dev` emulates R2; the preview cannot load there because the object is not on the real media host. Gate: `admin/test/uploads.test.mjs`.

## Citas (appointments at the VIP room)

- Migration `0008_appointments.sql` (`appointments`, `appointment_events`). **Not applied anywhere yet** (apply to the staging D1 first; production waits for Julio's OK). The public page `/appointments` and the edge route `GET|POST /api/appointments` need it on the D1 the Pages project is bound to.
- A visitor **requests** a slot; the shop **confirms** by WhatsApp and has the last word. Slots are one hour on the shop's hours grid (Panama time; `HOURS` in `src/lib/appointment-logic.ts`, Mon-Fri 10-17, Sat 10-15, **not yet confirmed by the shop**), from 12 h ahead to 28 days. A slot holds at most **2 confirmed** appointments; requests never count, and the confirmation re-checks it inside the same statement. Free slots are read live from D1.
- Public limits live inside the insert: 20 requests per minute overall, 6 open requests per slot, 3 open per WhatsApp number; a repeat for the same slot is a quiet success; honeypot; no IP stored; fixed Ley 81 consent text **v1 (a draft, needs the shop's read-through)**.
- The admin tab **Citas** (`GET /admin/api/leads/appointments`, `PATCH|DELETE .../<id>`; **owner and sales only**, the editor never sees them): Por confirmar / Confirmadas / Pasadas, a "confirmar" that fails with "slot full" or "slot passed", a WhatsApp link with the confirmation message prefilled, a **quote** (price, valid-until, note) the shop records on a *sell* appointment (the client never sees it), and ARCO delete. Events carry the id, statuses and the quote amount, never a name, number or e-mail.
- Gates: `npm run test:appointments` (public rules against real SQLite) and `admin/test/appointments.test.mjs`.

## Catálogo público (`/catalog`)

- Prerendered, `noindex`, prices shown: the pieces the site lists today (sold ones left out), dated with the **build date** (a publish triggers a build, but so does any deploy). The visitor picks a printable page (print stylesheet; "Save as PDF" in the browser's dialog) or an Excel file (CSV with BOM, formulas neutralised, filename and a column carry the date), and can filter by brand. `/compare` is the comparison sheet. No paid rendering. Gate: `npm run test:catalog-export`.

## VIP (invite-only menu)

- Migration `0009_vip.sql` (`vip_invites`, `vip_entries`, `vip_events`, and `appointments.invite_id`). **Not applied to any D1 yet.**
- **Why separate tables:** the publish job exports `items` and `campaigns` into the public site (watches.json, catalog.json, llms.txt, sitemap). A private piece kept there could leak, so the VIP menu lives apart and is fetched at request time with an invite code. Nothing in it is prerendered, indexed (`/vip` is `noindex`, disallowed in robots, not in the sitemap) or in a feed.
- **Invite = a code per client**, 12 Crockford characters (60 bits), made in the admin and shown **once** as a link `https://panamatreasures.com/vip#t=CODE`; only a SHA-256 hash is stored. The part after `#` never reaches a server or a log; the page reads it and removes it from the address bar. A wrong, revoked or expired code is the same 404. The invite has a shop note (`label`, personal data: admin only, never in an event) and an optional expiry; revoke closes it at once; `uses` and `last_seen_at` are kept (no IP).
- **Public:** `/vip` (gate: type or paste the code; or open the link) and `POST /api/vip/menu` (edge, `DB` binding, same-origin only). The menu has pieces and offers (ES/EN, optional price, optional picture). **Book a private appointment** links to `/appointments#vip=CODE`; the appointment stores `invite_id` and the Citas board shows "Invitación VIP" with the note and lists those first. It does not promise a faster answer.
- **Admin screens VIP (Clientes) and Menú privado (Inventario)** (v78: one API, `/admin/api/vip...`, **owner and editor**; sales never; two tabs, `vip` and `private-menu`, two files, `vip.js` and `private-menu.js`): create/revoke invites in VIP; add, edit, hide, delete entries in Menú privado; picture upload to R2 as `vip/<hash>.<ext>` (anyone holding that link can open it, so nothing confidential). Events carry ids and field names only.
- Brute force: 60 bits make guessing infeasible; a WAF rate limit on `POST /api/vip/menu` is a good second line (dashboard, Julio).
- **v32 — clients and reserved pieces (migration `0015_vip_clients.sql`, local only, NOT applied anywhere).** Numbered 0015 because 0013/0014 belong to the local jewelry branch.
  - **Lista VIP:** `vip_clients` (name, WhatsApp, interests watch/jewelry/gem, notes, consent note and date) and `vip_purchases` (description and date only, no price). An invite can belong to a client (`vip_invites.client_id`; the label is the client's name). "Enviar por WhatsApp" opens `wa.me` prefilled from the staff member's own phone; nothing is sent from the system. Personal data: admin only (owner and editor), deleted on request (the client, the purchases and a revoked invite that loses the name), never in an event (`vip_client_events` keeps ids and field names only).
  - **Reserved pieces:** a VIP piece is a `vip_entries` row with the watch's details and `reserved_until` (end of that Panama day). It is NEVER an `items` row, so no export, feed, PDF, sitemap or campaign can see it (`admin/test/vip-clients.test.mjs` fails if any file outside the VIP ones names the VIP tables, or if a VIP piece lands in `items`, specs, photos or the approval queue). After the last day it leaves the menu by itself and is not published; the team enters it through "Nueva pieza" if it goes on sale. No prices for now (price empty = "Consultar").
- Gates: `npm run test:vip` (public rules, SQLite) and `admin/test/vip.test.mjs` (including a drift test: the admin's code format and hash must match the public side).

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

## Clientes: Por responder, Agregar cliente, Descargar lista
- **Por responder** (`GET /admin/api/clients/todo`, tab id `todo`, first screen of Clientes): citas por confirmar, consultas «Comparte tu pieza» sin responder, registros de campaña sin atender, próximas citas (confirmed, future) and the VIP count. The API sends each block only to the roles that may open its own list: appointments and consultas to owner and sales, registrations and VIP to owner and editor (`todo-format.js` draws what arrives; a button appears only if the person has the target screen). Five items per block, then a button to the full list.
- **Agregar cliente** (a dialog from Por responder, owner and editor): name, WhatsApp, interests (watch / jewelry / gem), how and when the person agreed to be contacted (**required**, Ley 81 de 2019) and optional notes. It reuses `vip_clients` and `parseClient` with `{ creating: true }`: a new client needs a name, a WhatsApp and a consent note (400 with `fields`, one Spanish line per field next to the field); editing an existing one is still partial.
- **Descargar lista**: one CSV per list, each behind the roles of its own screen. VIP clients `GET /admin/api/vip/clients.csv` (owner, editor), registrations of every campaign `GET /admin/api/campaigns/registrations.csv` with a Campaña column (owner, editor; it also leaves a `registrations_exported` history line on each campaign, like the per-campaign download), appointments `GET /admin/api/leads/appointments.csv` (owner, sales), consultas `GET /admin/api/consultas/export` (owner, sales; from #107). BOM, CRLF, Spanish headers, Panama time, formulas neutralised (`lists.js`, `registrations.js`, `consultas.js`). Every download writes one Worker log line `clients.exported` with the list, who and how many; never a name or a contact. An events table would need a migration (not done).
- **Columns:** from 1100 px the screen is laid out as columns (`todoColumns` in `todo-format.js`): Por responder (citas, consultas, registros), Próximas citas, Listas (Agregar cliente, VIP, Descargar lista); a column a role has no data for is not drawn; stacked on a phone.
- **Not in this change:** the merged "Todas" list in Por aprobar (it needs three endpoints behind one Aprobar bar).
- Tests: `clients-lists.test.mjs` (required fields, the four CSVs and their roles, the log line, the blocks per role), `todo-format.test.mjs`; `summary.test.mjs` no longer fails by chance when a timestamp contains "5076".


## Campañas: eliminar, archivar y el siguiente paso
- **Eliminar borrador** (`DELETE /admin/api/campaigns/<id>` with `{ confirm: "<id>" }`, owner and editor): only a campaign that is a `draft`, was never `ready` (its history has no `status` event to or from `ready`) and has no registrations. The guard is inside the SQL (`deleteCampaign`), so a stale screen or a race cannot delete; otherwise 409 `campaign_not_draft` / `campaign_was_ready` / `campaign_has_registrations`. Its pieces go with it, its history keeps a `deleted` line, and `meta.campaign_seq_floor` keeps the next `cmp-NNN` above it (no id is handed out twice). Nothing publishable changes, so `last_change_at` is not touched. `GET` of a campaign returns `deletable`.
- **Archivar**: anything else is archived (`status: archived`, the existing PATCH): it leaves the site at the next Publicar and keeps its pieces, registrations and history. Both buttons sit at the bottom of the campaign screen and ask in a styled in-page dialog (`confirm-dialog.js`, `askConfirm`), not the browser's `confirm()`.
- The hard-coded "Crear Black Friday Weekend con un clic" is gone from "Nueva campaña".
- **Borrador → Lista → En vivo**: a sticky bar at the bottom of the campaign screen (above the phone menu bar) with the three steps and one "Siguiente: …" line from `nextStep()` in `campaigns-format.js` (pieces, then dates, then "Lista", then Publicar). Texts are drafts until Julio approves them.
- Tests: `campaigns-api.test.mjs` (delete rules, id floor, stale screen), `campaigns-format.test.mjs` (`nextStep`).

## Menú lateral con subpantallas y título de página con contexto
- **Wide screen (≥ 960 px):** each entry with more than one screen (Inventario, Clientes, Campañas) lists them under it in the sidebar, always visible; the chips above the page are hidden. The Relojes / Joyas / Gemas filter of "Por aprobar" stays as chips (it filters a screen, it is not one). **Phone:** unchanged, the fixed bottom bar of 5 entries plus the chips.
- A screen a role lacks is never drawn (`buildNav` filters the views; the sidebar and the chips both come from it). The queue count shows on Inventario and on "Por aprobar".
- **Page title** (`pageHead()` in `nav.js`): the screen's name and one line of context (`about` on each view). The old breadcrumb bar is gone. The repeated card titles inside Citas, Próximamente and VIP were removed; Por responder shows its own line only when nothing waits. All `about` texts are drafts until Julio approves them.
- Palette: the dark gold is unchanged; the uppercase, letter-spaced style was removed from the sidebar ("Panel del equipo", the role).
- Tests: `nav.test.mjs` (`pageHead` for every screen of every role, the sub-screens per role).

## Por aprobar > Todas
- **"Todas"** is the first chip of Por aprobar (and the screen it opens on): watches, jewelry and gems waiting for approval in one list, grouped by batch (one file, or one piece typed by hand), with **one Aprobar / Rechazar bar** (`drafts-all.js`, pure parts in `drafts-all-format.js`). It is not a tab of the API: `buildNav` adds `approve-all` when a role has at least two of the three queues, so sales never sees it and a role with one queue gets no merged list.
- No server change. It reads `GET /admin/api/drafts` and `GET /admin/api/jewelry-drafts` (jewelry and gems share that table) and sends each decision to the queue it belongs to: `drafts/approve|reject` for watches, `jewelry-drafts/approve|reject` for the rest. The two tables number their ids separately, so the selection holds keys (`w:5`, `j:5`) and `splitSelection` turns them back into one id list per endpoint. A failure in one request never hides the other's result (each failure gets its own toast); only approving a watch marks the site as having unpublished changes.
- Photo upload and Retirar work on each row (same rules as in each queue: the owner, or whoever submitted it). Importing a file stays in Relojes / Joyas / Gemas, where each template is.
- **Fixed:** the gem count of the badges read `summary.gemDrafts.pending`, which the API never sends (it sends `jewelryDrafts.gems`), so pending gems never showed on their chip or on Inventario. `badgeCounts` now reads the real shape and adds the total for "Todas".
- Demo: three invented watches, two jewelry/gem pieces and one rejected piece wait in the queue, and the demo now serves `/admin/api/jewelry-drafts`. Tests: `drafts-all.test.mjs`, `nav.test.mjs`.

## Buscar y filtrar en Citas, Consultas y VIP
- Each list has a search box and one row of chips per filter, drawn by `filterBar()` in `list-filter.js`; the matching is pure and lives in `filter-format.js` (`textMatch`, `filterItems`, `countBy`, `shownLine`). The lists are small and already in the browser, so nothing changes in the API.
- The search ignores case and accents, every word must appear in some field, and a phone number matches however it was typed (`6000-0000` finds `+507 6000 0000`; fewer than 3 digits only match as plain text).
- **Citas:** search over name, WhatsApp, e-mail, piece, message, invitation label; chips by estado and tipo. The "2 de 2 citas confirmadas" count of a horario still counts every appointment, not only the ones that match. While something is filtered, empty blocks are left out and "Pasadas y cerradas" opens by itself.
- **Consultas:** name, contact, material, certainty; chips by estado and producto. **VIP (Clientes VIP only):** name, WhatsApp, notes, consent, interests, purchases; chips by interés and by invitation (active / none). "Nuevo cliente" stays outside the search. The Invitaciones list and the Menú privado screen (Inventario) have no search yet.
- The counts on the chips are plain text (not the gold badge) and always come from the whole list. Texts are drafts until approved. Tests: `list-filter.test.mjs`. The demo's Citas now has six invented appointments and VIP two more clients.

## Toques de 44 px en el teléfono
- On a phone (≤ 959 px) or any touch screen (`pointer: coarse`) every control answers a tap in a box at least 44 px tall: `.btn.sm` (36 px for a mouse, 44 on touch), the browser's file picker button, plain text links inside a screen (WhatsApp, e-mail, the piece: the extra height is `padding-block`, which grows the tap area and not the line), the folding headers (`details.card > summary`, the VIP client rows) and the tick box that picks a piece in Por aprobar (now inside a 44 px `label.dr-pick`). With a mouse on a wide screen nothing changes.
- **How it was checked:** the demo at 375 px, 14 screens, every `details` opened, 1,702 controls measured with `getBoundingClientRect` (a checkbox counts through its label): **0 under 44 px** (before: 17 kinds under 44 px). Also measured, 498 controls, with the "Agregar cliente" dialog and a campaign and a piece opened: 0. At 1280 px the sizes are unchanged on purpose. `touch-targets.test.mjs` only keeps the CSS rules from being deleted; it does not measure.
- **Not measured:** the "Revisar y publicar" and confirmation dialogs (their buttons are plain `.btn`, 44 px), the campaign bar in every state, anything that needs real data, and a real phone.

## Resumen: ventas del día y del mes, e inventario por marca
- Two full-width cards at the bottom of Resumen, hand-drawn as SVG (`charts.js`, built with `createElementNS`; no library, no `style=""`, colours from classes in `admin.css`). Stepped greys **and** a pattern (solid light = Disponible / past days, hatched = Reservada / today, dark with an outline = Vendida), so no meaning rests on shade alone. The bars use percentages and no `viewBox`, so the hatch keeps its angle at any width.
- **Ventas** (a small window): three numbers, **Hoy**, **En <mes>** and **Sin vender hoy**, then one column per day of the current month (days still to come are a small tick, today is hatched; day numbers under 1, 5, 10, 15, 20, 25 and the last day, plus today in bold). It replaced a weekly chart that Julio could not read. Counts pieces (watches, jewelry and gems) whose `items.sold_at` falls on each day of the month in Panama time (`dailyCounts()`; the day changes at 00:00 Panama = 05:00 UTC). A piece that goes back to Disponible loses its `sold_at`, so it leaves the count; **a sold piece with no date is not counted** (see "Not verified"). Below: one bar of **what is not sold today** (Disponibles solid, Reservadas hatched), from the `inventory` and `jewelry` counts Resumen already gets.
- **Inventario por marca:** watches only (jewelry and gems have no brand), **every brand** (no "Otras"), each row leads with "N sin vender de T" (disponibles + reservadas; the dark segment is what was sold); on a wide screen the list flows into two columns.
- Each card has a sentence in words, a legend, and **"Ver como tabla"** (a real `<table>`, with the totals in a footer); an empty chart says so instead of drawing nothing. Same data for every role: Resumen already shows the sold count to all of them. A history of unsold pieces over time is deliberately **not** drawn: nothing stores it (seeded pieces share one `created_at`, deleted or re-opened pieces leave no trace), so it would be invented.
- `GET /admin/api/summary` gains `charts: { brands: [{ brand, status, n }], sold: { monthStart, today, days: [n, ...] } }` (two small queries: `countWatchesByBrandStatus`, `listSoldTimes`). The rules are in `public/admin/charts-format.js`, shared with the Worker through `src/lib/charts.js`. Tests: `charts-format.test.mjs`, `summary.test.mjs`.
- **Not verified with real data:** the production D1 was not read (the permission was denied in v39). Pieces that were seeded or imported as Sold may carry the seed or import date in `sold_at` (or none), so a month can show a spike on the import date or undercount; the demo's daily sales are invented. On the 1st of a month the card starts again from zero (it shows the current month only).

## Por aprobar > Todas: vista «Catálogo» (v40)
- A switch **Catálogo | Lista** above the queue (Catálogo by default; the choice is kept in `localStorage`, best effort). Catálogo draws the pieces as square-photo cards, three to a row on a wide screen and two on a phone, like the public catalog, so they can be seen **before Publicar** and a missing or bad photo is noticed.
- Two blocks: **Esperan aprobación** (the pending drafts, with the owner's checkbox and the same Aprobar / Rechazar bar) and **Aprobadas recientemente** (approved drafts whose item still exists and is not Sold, with **the photo the item has now**: the screen also reads `GET /admin/api/inventory` and `GET /admin/api/jewelry`, best effort, because the draft's photo is only the first one). A chip **Sin foto (N)** keeps only the cards with no photo.
- **Agregar / Cambiar foto** on every card: a pending draft uses its own endpoint, an approved piece `PUT /admin/api/photos/<id>` or `/admin/api/photos/jewelry/<id>` (owner and editor). **Vista previa** (tap the photo or the button) opens a dialog with the big photo, price and details; an owner can Aprobar / Rechazar a pending piece from it.
- No server change. Pure parts in `drafts-all-format.js` (`indexItems`, `catalogCards`, `onlyMissing`, `missingCount`, `photoPath`), tests in `drafts-all.test.mjs`. The demo gains invented photos (grey tiles), two approved jewelry pieces and `GET /admin/api/jewelry`.
- **Texts are Spanish DRAFTS** (Catálogo, Lista, Sin foto, Esperan aprobación, Aprobadas recientemente, Vista previa, the hint under the second block). Not verified: real photos from the media host, changing the photo of an approved piece on the real D1, the length of the approved block with ~40 pieces, a real phone.

## Escritorio: the dashboard as a board of boxes (v40)
- **Resumen is now "Escritorio"** (menu entry, page title and context line; the route `#/summary` and the API are unchanged). It is laid out as a board, like a project-management dashboard: **four figures** on top (Sin vender hoy, Vendidas, Ventas en <mes>, Ventas hoy), then two columns of boxes (twelve-column grid from 1100 px; one column on a phone, the figures two by two): **Qué necesita atención** (with its count) and **Ventas de <mes>** on the left, **Campaña** and **Inventario** on the right, and **Inventario por marca** across the bottom. Every box has a header with its title and what it offers (a count, a month, its button).
- **Graphs and tables:** Ventas is a column graph with a **vertical axis** (whole pieces, at most five lines: `axisTicks`) and dashed grid lines, plus a table of the last days that had sales and the month's total, always visible. Inventario is a table (rows: Disponibles / Reservadas / Vendidas; columns: Relojes, Joyas y gemas, Total). Inventario por marca is a **table with a bar in each row** (Disponibles solid, Reservadas hatched, Vendidas dark): Marca, Estado, Sin vender, Disponibles, Reservadas, Vendidas, Total, with a totals row; on a phone only Marca, Estado, Sin vender and Total.
- No server change. `charts.js` draws the graphs and `box()`; `summary.js` assembles the board. Tests: `charts-format.test.mjs` (`axisTicks`, `salesDays`, scaled `columnHeights`) and `nav.test.mjs`.
- **Texts are Spanish DRAFTS** (Escritorio and its context line, the four figure labels and their lines, Piezas vendidas por día, Últimos días con ventas, Total del mes, Estado). Not verified: the real D1 numbers in the new boxes, a real phone.

## Joyas y gemas al menú privado (v42)
- **Decision (Julio, v41):** jewelry and gems do **not** go to the public `/jewelry` (the switch `.github/release-allowed-jewelry.txt` stays off, the banner "Nuevo inventario muy pronto" stays). Once approved they go into the **private (VIP) menu**. It is a **copy**: the piece stays in the inventory, later edits there are not mirrored, **no price is copied** (the menu shows "Consultar"; the owner sets one on the entry). The piece code (`PJ-086`) is stored in `vip_entries.reference` and is the de-duplication key, so pressing twice never duplicates. **No migration.**
- **Three ways, in Por aprobar > Todas > Catálogo** (owner and editor, the roles that have the `vip` tab): (1) a button **Agregar al menú privado** on each approved jewelry or gem card and in its Vista previa; a piece already there shows the badge **En el menú privado** instead; (2) a bar under **Aprobadas recientemente** with a tick box on each card: **Agregar las elegidas (n)** and **Agregar todas (N)** (the second asks first, because invited clients will see the pieces); (3) in the Aprobar bar a tick box **Agregar las joyas y gemas al menú privado al aprobar**, checked by default: the approval request carries `addToVip: true` and the toast adds what was copied.
- **API:** `GET /admin/api/vip/from-jewelry` -> `{ refs: ['PJ-001', ...] }`; `POST` with `{ ids: ['pj-001'] }` or `{ all: true }` -> `{ added, existing, skipped }` (piece codes; Sold pieces are skipped). `POST /admin/api/jewelry-drafts/approve` accepts `addToVip: true` and then also answers `vip: { added, existing, skipped }`. Server code: `jewelToEntry` / `vipRef` in `lib/vip.js`, `vipJewelRefs` / `copyJewelsToVip` in `lib/admin-db.js` (the only files that name the VIP tables, besides `routes/api.js`). If the menu's list cannot be read, the screen draws nothing about the menu (every piece would look as if it were missing).
- Pure parts in `drafts-all-format.js` (`vipCode`, `vipCandidates`, `vipMissing`, `vipMissingItems`, `vipBarText`, `vipAddedMessage`); tests in `drafts-all.test.mjs` and `vip-jewelry.test.mjs`. The demo keeps the copies in memory.
- **Texts are Spanish DRAFTS** (Agregar al menú privado, En el menú privado, the bar sentence, Agregar las elegidas, Agregar todas, the confirmation, the Aprobar tick box, the sentences of `vipAddedMessage`). **Not verified:** the real D1, real photos, a real phone, what an invited client sees in the menu; no e-mail is sent. Before adding the approved pieces, review their prices in the inventory (some looked like placeholders such as `$1,000,000`).

## Vista previa por pieza (v43–v44)
- **Inventario > Relojes** and **Inventario > Joyas y gemas** (gems share the jewelry list and card): every card shows an 80 px square photo (`.item-thumb`, a real button) next to the N.º and title. Tapping it opens a native `<dialog>` (`cg-dlg`, the same one Catálogo uses) with the N.º, title, big photo, a "price · state" line, the details and, for watches, the "En el sitio" badge. **Cerrar** closes it; **Editar** closes it, opens that card's edit panel and scrolls to it. No photo: a "Sin foto" tile on the card and "Esta pieza todavía no tiene foto." in the window.
- **Por aprobar** (Relojes, Joyas, Gemas, and the **Lista** view of Todas): every row gets the same small photo (`draftThumb`) instead of the plain image; the window is read-only (**Cerrar** only), says "Sin número todavía" (a draft gets its PJ-/PG-/reference number when approved) and "Por aprobar" as its state. The **Catálogo** view of Todas already had its own Vista previa (v40) and is untouched.
- **Photo source:** watches try the photo uploaded from the admin, then `siteImage` (the public site's), the same order as the edit panel; jewelry, gems and drafts use the uploaded photo only. `<img>` walks the list on `error` until one loads.
- No server change, no migration. New files: `piece-preview.js` (DOM: `thumb`, `openPreview`, `draftThumb`), `piece-preview-format.js` (pure: `photoSources`, `previewLines`), `test/piece-preview.test.mjs`. Edited: `inventory.js`, `jewelry.js`, `drafts.js`, `jewelry-drafts.js`, `drafts-all.js`, `admin.css` (end of file: `.item-id`, `.item-thumb`, `.pv-media`, `.pv-head`, `.dr-main .item-thumb`). The demo gives the first two watches an invented grey photo, adds a gem (PG-001, "Zafiro") and a photo to the pending esmeralda.
- **Texts are Spanish DRAFTS** ("Vista previa de …", "Esta pieza todavía no tiene foto.", "Sin número todavía", "Por aprobar", Editar, Cerrar). **Not verified:** the real D1, real photos (the demo shows "Sin foto" for most watches because the public site's photos do not load there), a real phone, the thumbnail tap on a touch screen (only a scripted click), keyboard / Escape in the dialog by hand.

## Escritorio: una caja con calendario (v45)
- **"Revisar ASAP" (antes "Qué necesita atención") y la caja "Campaña" son una sola caja** (ancho completo, arriba del Escritorio): las filas de atención a la izquierda y el **calendario del mes** a la derecha (en el teléfono, uno debajo del otro). La caja de campaña ya no existe; su botón pasó al encabezado ("Ver campañas", o "Crear campaña" si no hay ninguna). **Las cuatro cifras de arriba se quitaron** (Sin vender hoy, Vendidas, Ventas del mes, Ventas hoy): esos números ya están en la caja de ventas (insignia del mes y frase de hoy) y en el total de la tabla de inventario. Debajo, a todo el ancho: las ventas del mes (gráfica a la izquierda, filas de los últimos días con ventas a la derecha, como la caja de atención) y el inventario en una sola tabla.
- **El calendario** (`calendar.js` dibuja, `calendar-format.js` calcula; sin DOM, con pruebas): un mes a la vez (el actual, con flechas al mes anterior y al siguiente), semanas de lunes a domingo, días en hora de Panamá. La **campaña** es una barra dorada bajo los días de su ventana (la fecha de fin cuenta como último día); la **cita** es un punto: **lleno = confirmada, anillo = por confirmar** (una forma, no un color). Hasta 3 puntos por día y «+n». Cada día lleva su texto para lector de pantalla («5 de diciembre: Black Friday Week termina; 1 cita confirmada…»). Debajo, la leyenda y las campañas que tocan ese mes con su fase y fechas. Solo lectura.
- **Datos** (`GET /admin/api/summary`): `campaigns.list` (campañas no archivadas con ventana: id, título, fechas, fase; **dueño y editor**) y `appointments.calendar` (citas `requested` o `confirmed` de ±un mes: solo `slotStart`, `kind`, `status`, **nunca nombre, número ni pieza**; **dueño y ventas**). Cada rol ve solo lo suyo: el editor ve campañas, ventas ve citas, el dueño ambas; sin ninguno de los dos no se dibuja calendario. Sin migración.
- Pruebas: `calendar-format.test.mjs`, `summary.test.mjs` (los datos del calendario, sin datos personales, por rol).
- **Textos en borrador** (Spanish drafts): «Calendario», «Mes anterior», «Mes siguiente», «Campaña», «Cita confirmada», «Cita por confirmar», «Todavía no hay campañas con fechas.», «Ver campañas», «Crear campaña».
- **No verificado:** datos reales de D1, un teléfono real, el calendario con lector de pantalla real, un mes con muchas citas, la caja sin campañas.

## Escritorio: atención y ventas lado a lado (v46)
- **Desde 1280 px de pantalla, "Revisar ASAP" (con el calendario) y "Ventas del mes" van lado a lado**, a la misma altura; el inventario sigue a todo el ancho debajo. Por debajo de 1280 px (y en el teléfono) van una bajo la otra. Si el API no manda las gráficas, la caja de atención ocupa todo el ancho.
- **Dentro de cada caja, el paso a dos columnas lo decide el ancho de la propia caja** (container query: desde 700 px), no el de la pantalla: una media caja en un portátil pequeño queda apilada (filas arriba, calendario abajo; gráfica arriba, filas abajo) y en una caja ancha queda en dos columnas.
- Solo CSS y una clase en `summary.js` (`bd-6`); sin servidor ni migración. **No verificado:** un teléfono real ni una pantalla de 2560 px.
