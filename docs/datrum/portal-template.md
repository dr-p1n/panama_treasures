# Portal template — file index and per-prospect swap

The live version is `/portal` on panamatreasures.com (`src/app/portal/`). This is
the map: which file holds what, which lines change per prospect, and which do
not. Line numbers are from the 2026-09-16 build; grep the constant name if they
have drifted.

Everything in the portal is browser-simulated. There is no backend to stand up,
no database, no credentials — copy the folder into any Next.js App Router project
and it runs.

## File index

| File | Lines | What it is | Change per prospect |
|---|---|---|---|
| `layout.tsx` | 20 | Route metadata (`noindex`) + provider mount | Only if the route is not `/portal` |
| `PortalShell.tsx` | 132 | Header, ES/EN toggle, tabs, demo ribbon | **Yes** — client name, tab labels |
| `DemoState.tsx` | 379 | The whole simulation: edits, staging, promote, deploy timeline, sessionStorage | **Yes** — branches, operator, deploy steps, validation band |
| `ui.ts` | 51 | Palette + `money()` / date helpers | **Yes** — palette |
| `page.tsx` + `PortalHome.tsx` | 246 | Overview: stats, module cards, pipeline, blockers | **Yes** — most of it is copy |
| `catalog/PortalCatalog.tsx` | 169 | Binds the real admin component to the demo store; deploy timeline | Only the intro line |
| `insights/PortalInsights.tsx` | 422 | KPI cards, daily chart, top items, channel bars, brand table | Labels only |
| `enquiries.ts` | 285 | Seeded sample activity + KPI maths | **Yes** — demand weights, channels, close rates |
| `photos/PortalPhotos.tsx` | 330 | Photo pipeline UI, step list | **Yes** — image path, model name |
| `photos/pipeline.ts` | 118 | Real alpha-sharpen + bbox-trim (port of `scripts/process-photo.py`) | No |
| `audit/PortalAudit.tsx` | 136 | Commit-history log + undo | No |

Each subfolder's `page.tsx` is a 5-line server wrapper. Nothing to change.

## Swap checklist

Do these in order; each is independent, so you can stop after step 3 and still
have a coherent demo.

**1. Identity — `PortalShell.tsx:42`, `:45`**
Client name in the header, and the label beside it.

**2. Deployment story — `DemoState.tsx:25-29`, `:56-83`**
- `STAGING_BRANCH` / `BASE_BRANCH` — the prospect's branch names.
- `DEMO_OPERATOR` — the person who would be clicking. Their name appears on
  every commit line in the audit log, which is most of why the log lands.
- `CATALOG_CSV_PATH` / `STATUS_OVERRIDES_PATH` — the two files edits write to.
- `DEPLOY_STEPS` — the five-step timeline. Lines 75 and 78-79 name this project's
  Pages project and hostname; both are visible on screen.
- `STEP_MS` (`:84`) is 1500, so a promote takes 7.5s. Long enough to narrate,
  short enough not to stall the room.

**3. The pitch — `PortalHome.tsx:28-98`**
- `modules` (`:28`) — the four cards. Each has `state: 'built' | 'spec' | 'next'`
  and a label. **The state chip is the honesty valve.** Only mark `built` what is
  actually built for that prospect; everything else says Phase N and the page
  reads as a roadmap rather than a claim.
- `blockers` (`:71`) — what is switched off and who owns it. For a prospect who
  has bought nothing yet this becomes "what we would need from you", which is the
  close.
- Stat labels (`:113-118`) — "Pieces in catalog" / "Value on display" are
  watch-shop words. Change them with the domain.

**4. Sample activity — `enquiries.ts`**
- `BRAND_PULL` (`:48`) — which names draw demand. Wrong names here is the
  fastest way for a prospect to notice the data is invented.
- `CHANNELS` (`:19`) — where an enquiry can come from, and the channel bars.
- `priceBand` / `closeChance` (`:61`, `:129`) — cheap items draw more enquiries,
  sold items drew more before they sold. Retune for a business with a different
  cadence: marine parts close faster and cheaper than watches.
- `SEED` (`:15`) is fixed on purpose. The same numbers come up every time, so a
  figure you quoted in the morning is still there in the afternoon.
- `DAYS` (`:16`) is 90; the window buttons offer 7/30/90.

**5. Photos — `PortalPhotos.tsx:51`, `:72`**
Only if the prospect has a photo problem worth showing. The model name and the
committed path are both on screen.

**6. Palette — `ui.ts:8-20`**
Six values. Match the prospect's site or it reads as someone else's product.

## The one structural step

The portal renders whatever `layout.tsx` passes into `DemoProvider`. Today that
is `watches` from `@/data/watches`, and the components read `brand`, `model`,
`reference`, `priceUsd`, `status`, `hasBox`, `hasPapers`, `images[0]`, `slug`,
`id`.

For a prospect with different inventory, map their data to that shape rather than
renaming fields across eleven files — a 20-line adapter beats a rename, and it
keeps this folder in step with the reference build.

If the prospect has no data at all, run it against this catalog and say plainly
that it is the last client's inventory. Borrowed data with the source named is
fine; borrowed data passed off as theirs is not.

## Rules that survive the swap

- **The demo store mirrors the real API's edit rules** (`DemoState.tsx:184-270`
  against `src/app/admin/api/watches/[id]/route.ts`): price band, SI/NO cells,
  commit message shape, which file each field lands in. When the route changes,
  this changes with it, or the demo starts promising behaviour the panel does not
  have.
- **No write path.** Every save, promote, undo and photo commit dies with the
  tab. That is what makes it safe to leave a demo URL open on a client's own
  domain, and it is why `/portal` is unlisted rather than Access-gated —
  `docs/hosted-admin-setup.md` has the reasoning.
- **State is shared across tabs.** An edit in the catalog shows up in the audit
  log and the deploy timeline. Keep that when adding a module; four screens that
  do not know about each other is a slide deck, not a demo.

## Which demo to bring

| Situation | Bring |
|---|---|
| Cold prospect, no repo, no meeting time | `admin-demo.html` — one file, opens from a USB stick |
| Prospect you are quoting, want the pipeline to land | this portal, config swapped |
| Client who already has a site you built | this portal on their own domain |
