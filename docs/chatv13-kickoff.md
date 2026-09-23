# Panama Treasures — chat v13 kickoff

Paste this as the first message of a new session. It assumes no memory of any
earlier chat.

**This file supersedes `docs/chatv21-kickoff.md`.** The numbering is not
chronological — v21 came first, this is newer. Read this one; v11 and v21 are
kept only for history.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am
Julio (DATRUM); Dario is the client. Repo `github.com/dr-p1n/panama_treasures`,
branch `main`, Next.js 15 → `@cloudflare/next-on-pages` → Cloudflare Pages.

## Deploy — never deploy by hand

Push to `main`; `.github/workflows/deploy.yml` builds and deploys to Cloudflare
Pages. There are no branch previews — the workflow runs on `main` only and
deploys with `--branch=main`, so a push is a production deploy of a site that has
been down twice. Verify with `gh run watch` and then `curl` the live URL. Confirm
before pushing unless I have already said to ship.

## Non-negotiable environment facts (each one caused an outage or a lost day)

**Two Cloudflare accounts with confusingly similar project names:**

| Thing | Account |
|---|---|
| DNS zone `panamatreasures.com` | `33dbf148af67da679f786bb131f21914` (Darioberbeyc@panamatreasures.com) |
| Pages project `panamatreasures-ecommerce` | same `33dbf148…` — **this is production**, CI deploys here |
| Pages project `panamatreasures` (`panamatreasures.pages.dev`) | Panamatreasurestech@gmail.com — older, **not** production |

- Apex `panamatreasures.com` = CNAME → `panamatreasures-ecommerce.pages.dev`, Proxied.
  Never point it at `panamatreasures.pages.dev` — cross-account → Error 1014 → cascading 522s. This took the site down twice.
- `www` CNAMEs to apex; deleting apex kills www too. MX/TXT are Google Workspace + DKIM/SPF — never touch.
- **Runtime env vars:** read via `getRequestContext().env` (see `src/lib/runtime-env.ts`), never `process.env`. Variables bind **per deployment** — setting one does nothing until a redeploy.
- **Never force-push `main`.** A stale clone force-pushed over it once and wiped 3.5 months of history.
- **Never run `npm run build` while `next dev` is running.** They share `.next`; the build clobbers it and the dev server dies with `Cannot find module './733.js'`. Stop the preview first. This cost a restart in v13.

## What is live now

- **Public site**: home, collection, per-brand pages, product detail, compare, sell-to-us, precious metals, services, resources, FAQ, about, legal pages. 17 routes, bilingual ES/EN.
- **Typography**: **Nunito** (h1/h2 and the h3 tier) + **Roboto** (body, hero subtext), from Google Fonts via `@import` in `src/styles/tailwind.css`. Two families site-wide. Replaced Barlow Semi Condensed + Noticia Text + Roboto, which themselves replaced Syne + Space Grotesk, all within v13. `font-subhead` is kept as its own token pointing at Nunito so the h3 tier can be re-pointed without touching 11 files again.
- **Hero**: H1 "La casa de relojes de colección, oro y piedras preciosas." / "The house of collector watches, gold and precious stones." Subtext is verbs then categories — `Compramos · Vendemos · Tasamos · Brokers de lujo — relojes de alta gama · oro · joyería · piedras preciosas`. Vertically centred (`items-center`, `py-40`); it used to be `items-end` and sat at the bottom of a full viewport.
- **Buy/sell table on the homepage**: six rows — gold, silver, luxury watches, diamonds & gemstones, fine & designer jewelry, antique coins & bullion — each with a gold silhouette.
- **Step silhouettes**: `src/components/Silhouettes.tsx` holds every filled gold pictogram, shared by `/precious-metals`, `/sell-to-us` and the homepage table. The two steps the buying pages share (the appraisal, the payment) deliberately carry the same picture on both.
- **Compare feature**: pick up to 4 watches, docked tray, shareable `/compare?w=slug,slug`.
- **Enquiry tracking**: every WhatsApp CTA routes through `/api/go/whatsapp`, which logs to a D1 `enquiries` table then redirects. **Still needs the D1 database + `DB` binding + remote migration** (`db/schema.sql`); until then the logging silently no-ops.
- **Admin (Phase 2)** at `/admin`: Access-gated catalog editor, bilingual. **Deployed but sealed** — 403 because the Access vars are unset. Setup: `docs/hosted-admin-setup.md`.
- **`/portal`**: internal demo of the admin, simulated in-browser, unlisted and ungated on purpose. `docs/datrum/portal-template.md` maps it for re-skinning per prospect.

## The schema / AI-visibility layer — do not let it rot

Every indexable page carries a page-level entity (`WebPage`, `CollectionPage`,
`ItemPage`, `AboutPage`, `FAQPage`) with `speakable`, `primaryImageOfPage`,
`inLanguage`, `dateModified`, and `@id` links to the website, the business and
the breadcrumb. Shared building blocks live in **`src/lib/schema.ts`** — one
definition per entity, one set of `@id`s. Do not hand-roll a new entity in a page
component; add it there.

Three generated static files, written at build time by
`scripts/generate-ai-index.mjs` from `src/data/watches.json`:

- `/catalog.json` — all available pieces as one JSON-LD document.
- `/llms.txt` — site map in the llms.txt convention, with store facts and citation notes.
- `/.well-known/security.txt` — RFC 9116, `Expires` regenerated every deploy.

**All three regenerate with a fresh date on every local build**, so they show up
dirty in `git status` after `npm run build`. Revert them before committing —
CI regenerates them at deploy time and they only add noise to a diff.

**`npm run test:jsonld`** parses every JSON-LD block in the built site.
**It reads `.next/server/app/**/*.html`, so it is a no-op unless you have just
built — and it still prints its success line, reporting "pages with JSON-LD: 0".**
Always `npm run build` first and check the page count is 108, not 0. It fails on:
missing required fields per type, any `Review`/`AggregateRating`, any own-domain
image URL that is not a file in `public/`, and any indexable page with no
page-level entity.

Security posture, which the schema work must not disturb: Mozilla Observatory
**A+ / 125**, 12/12. `scripts/inject-csp.mjs` regenerates per-route CSP with
sha256 hashes of each page's inline scripts during `pages:build`. Verify with:

```
curl -s -X POST "https://observatory-api.mdn.mozilla.net/api/v2/scan?host=panamatreasures.com"
```

## Where the copy lives

Most user-facing text is inline in client components via `t('<español>', '<english>')`
from `src/context/LanguageContext.tsx`. **Every string is edited in place, and both
languages must change together.** Default is English; Spanish comes from
`localStorage` or browser language on mount — which means **the Spanish copy is not
in the served HTML**. To check a Spanish string on the live site, grep the JS chunk,
not the page.

**Exception, and it matters:** content mirrored into JSON-LD lives in `src/data/`
so the page and the schema read the same words — `faqs.ts`, `about.ts`,
`precious-metals.ts` (what the counter buys, the designer-jewelry premium, and the
four steps), `articles.ts`. **Edit the data module, not a second copy in the
component.**

SEO metadata lives in `page.tsx` server components. The home `title` and
`description` are bilingual/Spanish — a deliberate break from the English-only
convention the rest of the site follows.

**Do not hand-edit `src/data/watches.ts` or `watches.json`** — generated by
`scripts/import-catalog-csv.py` from the CSV named in `scripts/_catalog-source.json`
plus `scripts/_status-overrides.json`. After any change to those sources:

```
python3 scripts/import-catalog-csv.py && git diff --stat src/data
```

SEO is tracked: `scripts/_keywords.json` holds target queries, and a weekly
workflow appends to `scripts/_rank-history.csv`. **Read that file before rewriting
anything that ranks** — `antique coins` and `fine jewelry` were widened rather than
replaced in the homepage table for exactly this reason.

## Decisions from v13 — do not silently reverse these

1. **No `Review` or `AggregateRating` anywhere.** Every product page once carried a 5-star review Panama Treasures wrote about its own watch. Google disallows self-serving review markup. The validator fails if it returns.
2. **`@dhiwise/component-tagger` runs in dev only** (`next.config.mjs`). It was 53–62% of every production page's HTML; `/collection` went 878KB → 318KB.
3. **Nav says "Agenda una sesión / Schedule a Session", but the sell page's H1, title and meta keep the vender/sell wording** — "sell my rolex panama" and "vender mi rolex panama" are tracked keywords pointing at that page.
4. **`/portal` is ungated on purpose.** Gating it would 403 exactly like `/admin`, which is the blocker it exists to work around.
5. **There is no image resizing layer.** `src/lib/image-loader.ts` returns `src` untouched, so whatever lands in `public/` is what every visitor downloads. Run new photos through `sips -Z 2000 -s formatOptions 80` before committing. The upside: the 1080×1080 logo can be scaled up freely, since the same bytes ship at any rendered size.
6. **Product pages exist only for `Available` pieces** (`generateStaticParams` + `dynamicParams = false`), which is why `availability: InStock` is unconditionally correct there.
7. **`offwhite` is the opacity base for 130+ text classes and must stay bright.** Dimming it to make the gold pop put `text-offwhite/50` — used 67 times, the most common text class on the site — at 3.55:1, under the 4.5:1 floor. The gold was lifted instead.
8. **The gold outranks the body grey, deliberately.** Measured on `#0f0e0c`: gold `#d4b483` is 9.79:1, body `#a8a5a0` is 7.86:1, headings 17.86:1. Before v13 the gold was 8.62:1 against body text at 15.75:1 — the accent was the dimmest thing on the page, which is why it read as dull. Keep gold above every line of body copy.
9. **The "Our story" block is off the homepage on purpose.** The founding paragraph and the storefront photo live on `/about`. The "Speak with our experts" CTA moved up into its slot.
10. **Silhouettes are filled, not stroked**, and live in one shared component. `/services` still uses the older stroked `ServiceIcon` line icons — that is the remaining inconsistency, not a second style to copy.

## Tone

Restrained, specific, no hype. It is a small physical boutique in Panama City,
not a global marketplace — the copy's strongest asset is that the store is real
and you can walk into it. Avoid superlatives and invented credentials: an
AI-generated "International Luxury Board" authentication seal was removed from
the About page for exactly this reason, and fake product reviews for the same one.
Never state a certification, valuation guarantee or provenance claim that I have
not confirmed.

## Open items

1. **The buy/sell table's "We Sell" column contradicts the rest of the homepage.** The table says gold, silver and antique coins are sold. The hero subtext says "Gold buyers" and the meta description says the shop *buys* gold, silver, fine jewelry and antique coins. The `<title>` says "Buy & Sell Gold". Two sources each way. **Nobody has resolved this — the original four rows were left exactly as they shipped, and the new jewelry row was set conservatively to buy-only.** Needs Dario.
2. **Blocked on Dario/dashboard** — Access app + policy on account `33dbf148…` for `panamatreasures.com/admin*`, plus `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `GITHUB_TOKEN` (fine-grained PAT, Contents: read/write, this repo only) as Production runtime variables, then redeploy.
3. **D1 for enquiries** — create the database, add the `DB` binding, run `db/schema.sql` remotely. The reporting spec needs one column the schema lacks: `customer_ref`.
4. **Admin Phase 3** — photo upload + background removal via Workers AI (`@cf/briaai/RMBG-1.4`), needs an `AI` binding. The pixel-math half is already in `src/app/portal/photos/pipeline.ts` — lift it rather than rewriting. **Phase 4** — audit log + undo.
5. **`/sell-to-us` keeps two copies of its own steps** — the rendered cards and a hand-written `HowTo` schema, both in `SellToUsClient.tsx`. They have already drifted: the schema says "In-person verification", the card says "Verification". `/precious-metals` avoids this by generating both from `src/data/precious-metals.ts`.
6. **Typography has never been verified by anyone but Julio.** Every font decision in v13 was made from specimen comparisons, not from seeing the rendered site — see the trap below.
7. **Exact store coordinates.** Currently `8.985, -79.508`, approximate to about 100m. The Google Maps pin drops straight into the `geo` block in `src/app/layout.tsx`.
8. **FAQ answers need Dario's read.** Accurate to the site's own policies, but my wording of them. `src/data/faqs.ts`.
9. **Photography** — interior, display cases, Dario at the counter. The street photo has legible licence plates.
10. **Catalog columns that would enrich schema** — no `color`, `material` or `gtin` in the CSV, so `Product` ships without them.
11. **`public/type-specimen.html`** is an uncommitted scratch page comparing font options. It is stale (it still shows Barlow and Noticia). Delete it.
12. **Local `main` is stale** in the main checkout; `git fetch && git branch -f main origin/main` when no other session is mid-flight. Several worktrees exist and other sessions may be running.

## DATRUM angle

This doubles as a white-label template. The reusable pattern — Access auth, Git
as the database, staging branch + promote, regenerate-in-CI — is in
`docs/datrum/client-admin-template.md`, with a standalone clickable demo at
`docs/datrum/admin-demo.html` and the richer in-app demo at `/portal`. Keep the
70% that does not change per client intact; if a request would force a change
there, say so.

## How I work

Verify before claiming — build it, run it, curl it. If something needs dashboard
or credential access you do not have, stop and hand back exact steps rather than
guessing at account-specific values. Be terse; no filler.

Four traps this project has caught repeatedly:

- **Attribute order.** Production HTML is minified and `type=` is not the first attribute, so `<script type="...">` regexes silently match nothing. It broke the JSON-LD validator once and two grep checks since.
- **The browser pane cannot render webfonts.** It substitutes a default face and records *zero* font requests, so typography cannot be judged there — and neither can a published artifact viewed through it. Start the dev server and open `http://localhost:3000` in a real browser instead. Do not build a preview that depends on the pane showing a typeface.
- **Font family names are not what people call them.** Google Fonts serves "Barlow Semi Condensed" (not "Semicondensed"), "Noticia Text" (not "Noticia") and "Alef" (not "Alelf"). Curl `https://fonts.googleapis.com/css2?family=…` and check for a 200 before wiring a font in; a wrong name 400s and the CSS silently falls back.
- **Check weights before assigning a face to a tier.** Noticia Text ships only 400 and 700; Alef the same. Any element wearing `font-light`, `font-medium` or `font-semibold` in such a face gets a browser-synthesized weight. Grep the tier's elements for weight utilities first.
