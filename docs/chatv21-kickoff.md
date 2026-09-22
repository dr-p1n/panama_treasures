# Panama Treasures — chat v21 kickoff

Paste this as the first message of a new session. It assumes no memory of v11–v20.

---

You are picking up Panama Treasures, a luxury watch dealer in Panama City. I am
Julio (DATRUM); Dario is the client. Repo `github.com/dr-p1n/panama_treasures`,
branch `main`, Next.js 15 → `@cloudflare/next-on-pages` → Cloudflare Pages.

## Deploy — never deploy by hand

Push to `main`; `.github/workflows/deploy.yml` builds and deploys to Cloudflare
Pages. Verify with `gh run watch` and then `curl` the live URL. A push to main
is a production deploy of a site that has been down twice — treat it as such and
confirm before pushing unless I have already said to ship.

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

## What is live now

- **Public site**: home, collection, per-brand pages, product detail, compare, sell-to-us, precious metals, services, resources, **FAQ**, about, legal pages. 17 routes, bilingual ES/EN.
- **Typography**: Syne (headings) + Space Grotesk (body/UI), both from Google Fonts via `@import` in `src/styles/tailwind.css`. Replaced Cormorant Garamond + DM Sans in v21. Headings are uniform — the italic gold-gradient accent word was removed from all 13 places it appeared.
- **Compare feature**: pick up to 4 watches, docked tray, shareable `/compare?w=slug,slug`.
- **Enquiry tracking**: every WhatsApp CTA routes through `/api/go/whatsapp`, which logs to a D1 `enquiries` table then redirects. **Still needs the D1 database + `DB` binding + remote migration** (`db/schema.sql`); until then the logging silently no-ops.
- **Admin (Phase 2)** at `/admin`: Access-gated catalog editor, now bilingual. **Deployed but sealed** — 403 because the Access vars are unset. Setup: `docs/hosted-admin-setup.md`.
- **`/portal`**: internal demo of the admin, simulated in-browser, unlisted and ungated on purpose. Built so the panel can be shown before Access exists. `docs/datrum/portal-template.md` is the file-by-file map for re-skinning it per prospect.

## The schema / AI-visibility layer (built in v21 — do not let it rot)

Every indexable page carries a page-level entity (`WebPage`, `CollectionPage`,
`ItemPage`, `AboutPage`, `FAQPage`) with `speakable`, `primaryImageOfPage`,
`inLanguage`, `dateModified`, and `@id` links to the website, the business and
the breadcrumb. Shared building blocks live in **`src/lib/schema.ts`** — one
definition per entity, one set of `@id`s. Do not hand-roll a new entity in a page
component; add it there.

Three generated static files, written at build time by
`scripts/generate-ai-index.mjs` from `src/data/watches.json`:

- `/catalog.json` — all available pieces as one JSON-LD document. An assistant answering "what Rolexes do they have" should fetch this, not 77 pages.
- `/llms.txt` — site map in the llms.txt convention, with store facts and citation notes.
- `/.well-known/security.txt` — RFC 9116, `Expires` regenerated every deploy.

Both feeds are discoverable from every page via `<link rel="alternate">`, and
`src/app/robots.ts` names the AI crawlers explicitly (which also forces them to
inherit the `/admin`, `/portal`, `/api` exclusions instead of a laxer default).

**`npm run test:jsonld`** parses every JSON-LD block in the built site and fails on:
missing required fields per type, any `Review`/`AggregateRating`, any own-domain
image URL that is not a file in `public/`, and any indexable page with no
page-level entity. Run it after `npm run build`. It currently reports 108 pages clean.

Security posture, which the schema work must not disturb: Mozilla Observatory
**A+ / 125**, 12/12. `scripts/inject-csp.mjs` regenerates per-route CSP with
sha256 hashes of each page's inline scripts (including the JSON-LD blocks) during
`pages:build`. Verify with:

```
curl -s -X POST "https://observatory-api.mdn.mozilla.net/api/v2/scan?host=panamatreasures.com"
```

## Where the copy lives

Most user-facing text is inline in client components via `t('<español>', '<english>')`
from `src/context/LanguageContext.tsx`. **Every string is edited in place, and both
languages must change together.** Default is English; Spanish comes from
`localStorage` or browser language on mount.

Highest-density files (count = `t()` calls):

```
46  src/app/sell-to-us/SellToUsClient.tsx   41  src/app/collection/CollectionClient.tsx
38  src/app/arco-rights/ArcoRightsClient.tsx 37 src/app/HomeClient.tsx
36  src/app/product/[slug]/ProductDetailClient.tsx  35  src/app/about/AboutClient.tsx
27  src/components/CompareTable.tsx         23  src/components/CompareTray.tsx
23  src/app/compare/CompareClient.tsx       20  src/app/resources/ResourcesClient.tsx
14  src/components/Footer.tsx               13  src/components/Header.tsx
10  src/app/faq/FaqClient.tsx
```

**Exception, and it matters:** content that is mirrored into JSON-LD lives in
`src/data/` so the page and the schema read the same words —
`faqs.ts` (10 Q&As, each answer's source page named in a comment), `about.ts`
(the three commitments), `precious-metals.ts` (what the counter buys + the four
steps), `articles.ts`. The legal pages' section arrays are hoisted to module
scope in their own client files for the same reason. **Edit the data module, not
a second copy in the component** — two copies of a policy is how a site ends up
promising different things in its markup than on its page.

SEO metadata lives in `page.tsx` server components. The home `title` and
`description` are now **bilingual/Spanish** — a deliberate break from the
English-only convention the rest of the site still follows.

**Do not hand-edit `src/data/watches.ts` or `watches.json`** — generated by
`scripts/import-catalog-csv.py` from the CSV named in `scripts/_catalog-source.json`
plus `scripts/_status-overrides.json`. After any change to those sources:

```
python3 scripts/import-catalog-csv.py && git diff --stat src/data
```

The importer now also measures each photo's real pixel dimensions into
`imageSizes` (stdlib `struct`, no Pillow) because the catalog PNGs are
bbox-trimmed per piece — 62 distinct sizes across 77 files, so nothing can be
assumed.

SEO is tracked: `scripts/_keywords.json` holds target queries, and a weekly
workflow appends to `scripts/_rank-history.csv`. Read those before rewriting
anything that ranks.

## Decisions from v21 — do not silently reverse these

1. **No `Review` or `AggregateRating` anywhere.** Every product page carried a 5-star review Panama Treasures wrote about its own watch. Google disallows self-serving review markup; it risked a manual action across all 77 pages. The validator now fails if it returns. Real reviews collected somewhere verifiable are the only way to get stars back.
2. **`@dhiwise/component-tagger` runs in dev only** (`next.config.mjs`). It was 53–62% of every production page's HTML. `/collection` went 878KB → 318KB. The dependency stays installed; dropping the `if (dev)` brings the attributes back if some tool needs them.
3. **Nav says "Agenda una sesión / Schedule a Session", but the sell page's H1, title and meta keep the vender/sell wording** — "sell my rolex panama" and "vender mi rolex panama" are tracked keywords pointing at that page.
4. **`/portal` is ungated on purpose.** Gating it would 403 exactly like `/admin`, which is the blocker it exists to work around. No write path, no real data, unlisted, noindex. Reasoning in `docs/hosted-admin-setup.md`.
5. **Fonts are Syne + Space Grotesk.** Adieu was the first choice for headings but it is a commercial licence with no files in the repo; swapping it in is one line in `tailwind.config.js`.
6. **There is no image resizing layer.** `src/lib/image-loader.ts` returns `src` untouched, so whatever lands in `public/` is what every visitor downloads. Run new photos through `sips -Z 2000 -s formatOptions 80` before committing. A 1.7MB camera original was loading on two pages before v21.
7. **Product pages exist only for `Available` pieces** (`generateStaticParams` + `dynamicParams = false`), which is why `availability: InStock` is unconditionally correct there.

## Tone

Restrained, specific, no hype. It is a small physical boutique in Panama City,
not a global marketplace — the copy's strongest asset is that the store is real
and you can walk into it. Avoid superlatives and invented credentials: an
AI-generated "International Luxury Board" authentication seal was removed from
the About page for exactly this reason, and the fake product reviews for the same
one. Never state a certification, valuation guarantee or provenance claim that I
have not confirmed.

## Open items

1. **Blocked on Dario/dashboard** — Access app + policy on account `33dbf148…` for `panamatreasures.com/admin*`, plus `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `GITHUB_TOKEN` (fine-grained PAT, Contents: read/write, this repo only) as Production runtime variables, then redeploy. Until then `/admin` is a fail-closed 403.
2. **D1 for enquiries** — create the database, add the `DB` binding, run `db/schema.sql` remotely. Reporting/insights (`docs/tracking-reports-insights-spec.md`) depend on it. Note the spec's retention/CLV metrics need one column the schema does not have: `customer_ref`.
3. **Admin Phase 3** — photo upload + background removal via Workers AI (`@cf/briaai/RMBG-1.4`). Needs an `AI` binding. The pure pixel-math half is already ported to TypeScript in `src/app/portal/photos/pipeline.ts` — lift it rather than rewriting. **Phase 4** — audit log + undo. Spec: `docs/hosted-admin-phases-2-3-4.md`.
4. **Exact store coordinates.** Currently `8.985, -79.508`, approximate to about 100m. The pin from Google Maps drops straight into the `geo` block in `src/app/layout.tsx`.
5. **FAQ answers need Dario's read.** They are accurate to the site's own policies but they are my wording of them. `src/data/faqs.ts`.
6. **Photography** — two real storefront photos now (`store-front.jpg`, `store-front-street.jpg`). Interior, display cases, Dario at the counter would let the remaining generic imagery go. Note the street photo has legible licence plates.
7. **Catalog columns that would enrich schema** — no `color`, `material` or `gtin` anywhere in the CSV, so `Product` ships without them. If the spreadsheet grows those columns the importer can carry them straight through.
8. **Local `main` is stale** in the main checkout; `git fetch && git branch -f main origin/main` when no other session is mid-flight. Several worktrees exist and other sessions may be running.

## DATRUM angle

This doubles as a white-label template. The reusable pattern — Access auth, Git
as the database, staging branch + promote, regenerate-in-CI — is in
`docs/datrum/client-admin-template.md`, with a standalone clickable demo at
`docs/datrum/admin-demo.html` and the richer in-app demo at `/portal`
(`docs/datrum/portal-template.md` maps what to change per prospect). Keep the 70%
that does not change per client intact; if a request would force a change there,
say so.

## How I work

Verify before claiming — build it, run it, curl it. If something needs dashboard
or credential access you do not have, stop and hand back exact steps rather than
guessing at account-specific values. Be terse; no filler.

Two traps this project has caught repeatedly: **attribute order** — production
HTML is minified and `type=` is not the first attribute, so `<script type="...">`
regexes silently match nothing (it broke the JSON-LD validator once and two of my
own grep checks); and **the browser pane substitutes a default face for any
webfont**, so typography cannot be verified there — open the real browser.
