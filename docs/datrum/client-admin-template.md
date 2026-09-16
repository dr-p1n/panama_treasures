# DATRUM Client Admin — white-label project file

A client-facing admin panel that lets a non-technical owner edit their own
inventory, with no database, no CMS licence and no hosting bill beyond what the
site already costs. Built and running for Panama Treasures; this file is the
reusable version.

Two ways to use it:

- **Pitch** — open `admin-demo.html`, change the `CONFIG` block at the top to the
  prospect's branding and inventory, and you have a clickable demo in ~15 minutes.
  No build step, no backend, no network. See [§6](#6-the-demo-file).
- **Build** — [§3](#3-the-70-that-does-not-change) is the architecture and
  [§4](#4-the-30-you-change-per-prospect) is the swap list. Reference
  implementation: `github.com/dr-p1n/panama_treasures`, paths given throughout.

---

## 1. The pitch in four sentences

Their website content lives in their Git repo. The admin panel writes to that
repo through the GitHub API, onto a staging branch, so nothing they touch is
live until they press **Promote**. Promoting merges the branch, which triggers
the deploy they already have. Every edit is an ordinary commit, so the audit
log, the diff and the undo are all just Git — nothing to build, nothing to back
up, nothing to keep running.

**What that is worth saying out loud to a prospect:** no monthly CMS fee, no
database to be breached, no "the CMS is down", no vendor lock-in — if they ever
leave, they keep a plain repo of their own content. The cost to run it is zero
above their existing static hosting.

**What it is not:** not a page builder, not e-commerce, not multi-tenant SaaS.
It edits structured records, well, for a handful of trusted users.

---

## 2. When this shape fits — and when it does not

| Fits | Does not fit |
|---|---|
| Content lives in the repo (CSV/JSON/MD/TS) and the site is statically built | Content already lives in a database the site reads at runtime |
| 2–10 editors, all trusted | Public sign-up, or dozens of editors |
| Edits are occasional — daily, not per-minute | High-frequency writes, or anything needing instant publish |
| A rebuild-and-deploy delay of a few minutes is acceptable | Live inventory that must reflect a sale within seconds |
| Records with a fixed shape: price, status, flags, photos | Freeform page layout and rich text |

If two or more land in the right-hand column, sell something else. The Git-as-
database trick buys its simplicity by accepting a deploy-shaped write latency;
pushing past that is where it stops being elegant.

---

## 3. The 70% that does not change

Five load-bearing decisions. Keep all five or the economics stop working.

### 3.1 Auth is the edge platform's, not yours

Cloudflare Access sits in front of `/admin*` and handles login, identity and
session. The app only ever **verifies** the JWT Access injects — it never
redirects to a login page, because redirecting loops forever on any hostname
Access does not actually cover.

- Reference: `src/lib/access-auth.ts`, `src/middleware.ts`
- Free up to 50 users. No password storage, no session table, no reset flow.
- **Fail closed in production, open in local dev.** Unconfigured = 403, never
  "allow".
- Emit *distinct* messages for the three failure modes — not configured / no
  assertion / invalid assertion. You will be debugging this without dashboard
  access at some point, and the message is the only signal you get.
- **Access can only gate a hostname whose DNS zone is on the same Cloudflare
  account as the Access application.** Confirm which account owns the zone
  *before* promising a URL. Getting this wrong produces an app that creates
  cleanly and gates nothing.

> **Portability caveat.** For a client whose DNS you do not control, Access may
> not be available. Fallback: a shared-secret gate behind the same
> `requireAdmin()` seam — swap the implementation, leave every endpoint alone.
> Decide per client; do not build both speculatively.

### 3.2 Git is the database

Edits are commits. There is no other store.

- Read/write via the **GitHub Contents API** (`GET`/`PUT /repos/{o}/{r}/contents/{path}`).
- All writes land on a long-lived staging branch, created on demand from the
  base branch the first time anyone edits.
- **Promote** = `POST /repos/{o}/{r}/merges` (staging → main), which triggers the
  existing deploy workflow. No new deploy logic.
- No admin endpoint writes to the live branch except that one merge.
- Reference: `src/lib/github-catalog.ts`
- Token: a **fine-grained PAT, `Contents: Read and write`, that one repo only.**
  Never a classic token, never org-wide.

### 3.3 Writes are SHA-pinned, so concurrent edits conflict instead of vanishing

Every `PUT` carries the file SHA that was read. If someone else committed
first, GitHub rejects it and the user is told to reload — rather than silently
overwriting a colleague. Surface it as a 409; do not retry it automatically.

This is about ten lines of code and it is the difference between "two people can
use this" and "two people will eventually lose each other's work".

### 3.4 Config is read at runtime, not build time

On Cloudflare Pages, dashboard variables exist **only as runtime bindings**. If
the site builds in CI and ships via `wrangler pages deploy`, a `process.env`
read returns `undefined` in production — silently, with no error.

- Read via `getRequestContext().env`, falling back to `process.env` for local dev.
- Reference: `src/lib/runtime-env.ts`
- Variables bind **per deployment**: setting one changes nothing until a redeploy.

This one costs a day of confused debugging on every project where it is
forgotten. It has already cost it on two.

### 3.5 If the site renders from generated data, regenerate in CI

Many of these sites don't read the source file directly — they read something
built from it (a generator turning CSV into typed data, resizing images, etc.).
That generator is usually Python or something else the edge runtime cannot run.

**Do not port the generator to the edge.** Add a workflow that runs it on the
staging branch and commits the regenerated output back:

- Reference: `.github/workflows/regenerate-catalog.yml`
- Trigger on pushes to the staging branch, filtered to the *source* paths.
- The regenerated files must **not** be in that path filter, or the bot's own
  commit retriggers the workflow forever.
- `concurrency` group so two quick edits regenerate in order rather than racing.

The admin endpoint then only has to patch one cell or one key. It never needs to
understand the whole data model.

> **The failure this creates, and the guard for it.** The generator, the local
> tooling and the admin must all point at the *same* source file. On Panama
> Treasures they silently drifted to different ones; rerunning the generator
> regenerated 42 records instead of 77, deleting every record whose photo the
> stale source could no longer name. Declare the source path **once**, in a
> file every consumer reads (`scripts/_catalog-source.json`), and make
> "regenerate, expect an empty diff" a step you actually run.

### 3.6 The UI contract

The shape users understand, in this order:

1. **A pending banner, always visible** — *"N pending changes on staging"* plus a
   **Promote to live** button, disabled when N = 0, with the pending commit
   messages listed under it. This is what makes "nothing is live yet" legible.
2. **Inline per-field autosave** — one field, one save, one commit. No form, no
   modal, no bulk Save button. Text commits on Enter *and* blur, deduplicated so
   one edit is never posted twice.
3. **Live vs pending are visually distinct** — the row shows the *live* value
   with a `live:` badge; an edited field is marked `pending`. The row does not
   silently adopt the new value, because the site has not adopted it either.
4. **Errors render next to the field, in full** — including the rejected value,
   still on screen. A validation message that explains the *consequence*
   ("this piece would disappear from the site") beats one that states a rule.
5. **A filter box** — anything past ~30 rows needs one.
6. **It works on a phone.** The owner will use it on a phone. Stack the columns
   below ~820px; check for horizontal overflow rather than assuming.

Reference: `src/app/admin/AdminCatalog.tsx`

### 3.7 Validate against what the pipeline will do, not just against types

The generator silently dropped records priced outside a band, so the admin
rejects prices outside that band and says why. **Find the equivalent rule in
each client's pipeline and enforce it at the edit endpoint.** Anywhere the
generator *filters or drops* input is a place a well-meaning edit can delete
live content.

---

## 4. The 30% you change per prospect

Work top to bottom; this is roughly the build order too.

| # | What | Where (reference repo) | Notes |
|---|---|---|---|
| 1 | Client name, colours, logo | `CONFIG.theme` in the demo; `const C` in `AdminCatalog.tsx` | Take colours from their live site |
| 2 | Entity nouns | `CONFIG.entity` | watch / boat / vehicle / unit / dish |
| 3 | Editable fields + types | `CONFIG.fields`; `CSV_COLUMN` + the field union in the edit route | The real per-client work |
| 4 | Validation rules | `parsePriceInput`, `formatSiNo` | Derived from §3.7, not invented |
| 5 | Source file shape | `src/lib/csv.ts` or a JSON equivalent | CSV, JSON, front-matter, TS |
| 6 | Where each field lives | `editCsvCell` vs `editStatus` | Often two files: the export, plus an overrides file for things the export cannot express |
| 7 | Repo, branches | `GITHUB_REPO`, `CATALOG_STAGING_BRANCH`, `CATALOG_BASE_BRANCH` | Env vars — no code change |
| 8 | Who gets in | Access policy emails | Also the commercial gate: their address goes on when they pay |
| 9 | Is there a generator? | `.github/workflows/regenerate-catalog.yml` | Delete the workflow if the site reads the source directly |

**Rule of thumb:** if a change means editing anything in §3, stop and ask whether
this client actually fits (§2). The template earns its keep by making rows 1–9
cheap; it stops being a template the moment §3 is negotiable.

### Field types worth having in the kit

| Type | Control | Writes | Watch out for |
|---|---|---|---|
| Money | text input, commit on Enter/blur | one cell | Preserve the file's existing number format rather than imposing one — sources differ (`" $1,700.00 "` vs `$1700`) |
| Enum / status | `<select>` | often an overrides file, not the export | The default value should be represented by *absence* of a key |
| Boolean | checkbox | one cell | Map to whatever the source uses — `SI`/`NO`, `Y`/`N`, `true` |
| Short text | text input | one cell | Quote/escape correctly for the format |
| Photo | upload + preview | a binary commit | Background removal via Workers AI, then commit the PNG. Heaviest field type; quote it separately |

---

## 5. Build order

Ship 1 and 2; they are most of the value. 3 and 4 are upsells.

1. **Read-only, gated.** `/admin` lists the records behind Access. Proves the
   auth story, which is the part that surprises people. Half a day.
2. **Editing + promote.** Staging branch, per-field save, pending banner,
   promote, regenerate workflow. This is the sellable product.
3. **Photos.** Upload, background removal, commit. Genuinely valuable to a
   dealer, and the most effort — scope separately.
4. **Audit log + undo.** Read `GET /repos/.../commits` and render it; undo is
   restoring a file from the parent commit through the same SHA-pinned write.
   **Do not build a log store** — Git already has author, timestamp and diff.

---

## 6. The demo file

`admin-demo.html` — one file, no build, no backend, no network. Open it in a
browser and it works, including from a USB stick in a meeting room.

Everything you change lives in the `CONFIG` object at the top:

```js
const CONFIG = {
  client: 'Panama Treasures',       // prospect name
  panelName: 'Admin',
  blurb: '…',                        // one line under the title
  theme: { bg, panel, accent, … },   // their colours
  entity: { singular, plural },      // what they sell
  fields: [ … ],                     // money / enum / boolean / text
  rows: [ … ],                       // 8–12 of their real products
  demo: { latencyMs, showConflictToggle, ribbon },
};
```

**Prep for a pitch, in order:**

1. Replace `rows` with 8–12 of the prospect's actual products, with real prices.
   Nothing lands like a demo full of their own stock.
2. Set `theme` from their site's colours, and `client` to their name.
3. Adjust `fields` to what they actually track. Drop what they don't; the layout
   adapts.
4. Point `image` at real product photo URLs if you have them.

**Demoing it — the three moments that sell it:**

1. Change a price → the banner counts up and the commit message appears. *"Nothing
   is live yet. Your site hasn't changed."*
2. Press **Promote to live**. *"Now it's live, and that's a commit in your repo —
   your history, your undo, forever."*
3. Tick **Simulate a concurrent edit**, then save. The 409 appears. *"If your
   colleague edits the same thing first, you get told. You never silently
   overwrite each other."*

Point 3 is the one that separates this from a spreadsheet, and it takes ten
seconds. Use it.

The demo intentionally carries a *"Demo — no data is saved"* ribbon. Leave it on:
it is a good-faith signal in a sales meeting and it stops a screenshot from
being mistaken for their live system. Change the wording in `CONFIG.demo.ribbon`
if you want, but keep something there.

**What the demo deliberately fakes:** login (there is none), the network, the
repo, and the deploy. Everything else — validation, conflicts, pending state,
promote — behaves as the real system does. If you are asked "is this real?",
the honest answer is that it is the real interface over a simulated backend,
and the built version is live for another client.

---

## 7. What to quote

Reusable across clients; the per-client cost is §4, not §3.

| Phase | Scope | Rough effort |
|---|---|---|
| 1 | Gated read-only admin | 0.5 day |
| 2 | Editing + staging + promote + regenerate workflow | 2–3 days |
| 3 | Photo upload + background removal | 2–3 days |
| 4 | Audit log + undo | 1 day |

Running cost is effectively zero: Access is free to 50 users, the repo is free,
CI minutes are negligible, and hosting is whatever the site already costs. Say
so — it is a genuine differentiator against a CMS subscription, and it is the
reason the maintenance conversation is easy later.

**Setup the client must do themselves** (you cannot, and should not, do these
with their credentials): create the Access application and policy on their
Cloudflare account, create the fine-grained GitHub token, and set the runtime
variables. Hand them exact steps —
`docs/hosted-admin-setup.md` in the reference repo is a worked example of the
level of detail that avoids a week of back-and-forth.

---

## 8. Pre-flight checklist

Before promising this to a prospect:

- [ ] Their content is in a repo, or can be, without a rewrite (§2)
- [ ] You know which Cloudflare account owns the DNS zone (§3.1)
- [ ] You know whether a generator step exists, and what it silently drops (§3.5, §3.7)
- [ ] The source-of-truth file is declared in exactly one place (§3.5)
- [ ] Their editor count is under ~10 and all are trusted
- [ ] They accept a few minutes between Promote and the change appearing

Before handing it over:

- [ ] Round-trip test: parse and re-serialise their real source file, byte-identical
- [ ] Regenerate with no edits → empty diff
- [ ] A stale-SHA write returns 409 and leaves the file untouched
- [ ] An out-of-range value is rejected with a message naming the consequence
- [ ] Works at 375px with no horizontal scroll
- [ ] Every admin endpoint calls the auth gate — not just the middleware matcher
