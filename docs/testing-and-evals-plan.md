# Testing & Evals — Software-Factory Discipline

## Context

The Panama Treasures product has matured past the "ship and fix" stage. Recent sessions have surfaced issues that a proper test/eval layer would have caught **before** deploy:

| Real incident this quarter | What would have caught it |
|---|---|
| Google Merchant `returnFees` enum invalid (4 pages flagged in GSC) | JSON-LD schema validation in CI |
| Stale `/product/rolex-datejust-16000` 404 indexed by Google | Sitemap-vs-routes diff check before deploy |
| Stripe references still in privacy policy after "integration paused" | Content-scan test: forbidden terms list |
| Cartier Santos photo crossed with Rolex Datejust photo | Photo-vs-data eval (LLM-judge or perceptual hash) |
| `/cdn-cgi/email-protection` 404 | Cloudflare obfuscation pattern → robots.txt rule |
| TAG F1 photo orientation horizontal (broke aspect ratio) | Image-dimensions sanity check |

Every one of these took human time to diagnose during Claude sessions. Each one is also automatable. This plan sets up the testing + eval infrastructure so Panama Treasures operates like a real software shop, with measurable confidence before each release.

---

## What we test vs what we eval

| | Tests (deterministic) | Evals (probabilistic / judged) |
|---|---|---|
| **Pass/fail** | Exact match — fails or passes | Score — graded against a quality bar |
| **What they answer** | "Does the code do what we said?" | "Is the output actually good?" |
| **Examples** | Importer produces 72 watches, schema is valid, redirect returns 301 | Does the photo match the data? Is the AI-removed background as good as `rembg`? |
| **When** | Every commit, blocking | Scheduled (weekly), informational |
| **Tooling** | Vitest, pytest, Playwright | LLM-as-judge (Claude API), human review queue |

Both matter. Tests prevent regressions in code we've already debugged. Evals catch quality drift in things that aren't binary right/wrong — like whether a watch photo actually depicts the watch.

---

## The test pyramid for this product

```
                    ┌─────────────────────────┐
                    │  Manual review (humans) │   rare, expensive
                    └─────────────────────────┘
                  ┌───────────────────────────┐
                  │  Evals (LLM-judge, perf)  │   weekly, monitored
                  └───────────────────────────┘
                ┌───────────────────────────────┐
                │  E2E browser (Playwright)     │   per-PR, key flows
                └───────────────────────────────┘
              ┌──────────────────────────────────┐
              │  Integration (importer + server) │   per-commit
              └──────────────────────────────────┘
            ┌─────────────────────────────────────┐
            │  Unit (Vitest + pytest)             │   per-commit, fast
            └─────────────────────────────────────┘
          ┌────────────────────────────────────────┐
          │  Static (tsc, eslint, schema validate) │   per-commit, blocking
          └────────────────────────────────────────┘
```

The base of the pyramid runs on every commit and gates the merge. The top runs on a schedule and surfaces issues to the admin's audit log.

---

## Phase 1 — Static checks + schema validation (smallest, biggest win)

**What:** the cheapest tests that would have caught the biggest recent incidents.

- **Re-enable TypeScript build errors.** Currently [next.config.mjs](next.config.mjs) sets `typescript: { ignoreBuildErrors: true }` and `eslint: { ignoreDuringBuilds: true }`. Flip both to `false` after fixing the existing errors. The bypass was a shortcut; it's now a liability.
- **Schema.org validator in CI.** Use Google's Schema Markup Testing Tool API (free) or `@google/structured-data-testing-tool` to crawl built pages and validate every JSON-LD block. Fails if any page produces a schema warning. **This is the test that would have caught `returnFees: "OriginalShippingFees"` before deploy.**
- **Forbidden-terms scan.** Configurable list of strings that must not appear anywhere in `src/**/*` or rendered HTML — `"Stripe"`, `"placeholder"`, any deprecated brand names. Driven by `scripts/forbidden-terms.json` so the team can update it without code changes.
- **Sitemap-vs-routes diff.** Crawl `<base>/sitemap.xml`, verify every listed URL returns 200 against the built site; verify every `Available` watch slug appears in the sitemap. Catches stale slugs in both directions.
- **`_redirects` target validation.** Every line in [public/_redirects](public/_redirects) must point at a URL that resolves to 200 on the built site.

**Tooling**: GitHub Actions, no new dependencies beyond what we add. All free.

**Effort**: ~4-6 hours.

---

## Phase 2 — Unit + integration tests for the catalog pipeline

**What:** test the most-edited surface in the product — the importer + admin tooling.

### Python importer (pytest)
- `test_kebab_slug` — slug derivation deterministic & idempotent
- `test_filter_excluded_brands` — Bulova/Citizen/etc never produce output
- `test_status_overrides_applied` — overrides flip status, drop `featured`
- `test_redirect_sync_idempotent` — running importer with unchanged catalog produces zero diff in `_redirects`
- `test_redirect_sync_adds_tombstone` — removing a slug → adds redirect entry with correct brand target
- `test_redirect_sync_drops_on_readd` — re-adding a slug → removes its tombstone

### Node admin server (Vitest)
- `test_slug_validation` — `^[a-z0-9][a-z0-9-]*$`, ≤120 chars, traversal rejected
- `test_approve_renames_staging_to_catalog` — uses tmpdir fixture
- `test_reject_unlinks_staged` — staged file gone, catalog untouched
- `test_edit_field_whitelist` — non-allowed field returns 400
- `test_concurrent_edit_handling` — when hosted version ships, GitHub SHA conflicts handled cleanly

### CSV editor (pytest)
- `test_round_trip_preserves_csv` — edit then revert produces byte-identical CSV
- `test_price_formatting` — `1700` → `" $1,700.00 "` matches existing rows
- `test_match_by_brand_and_ref` — handles brands with shared refs

**Tooling**: pytest (already standard), Vitest (replaces nothing, just adds testing). Both free.

**Effort**: ~6-8 hours.

---

## Phase 3 — E2E browser tests (Playwright)

**What:** the small set of user flows that absolutely must not break.

### Public site smoke tests
- Homepage loads, hero renders, 4 featured watches show
- Collection page loads, all 72 watches in DOM, filter dropdowns work
- Random product page (parameterized over all slugs) returns 200, shows photo + price + brand
- `/sitemap.xml` parses, contains all expected URLs
- `/robots.txt` includes `Disallow: /cdn-cgi/`

### Local admin smoke tests (against `npm run admin`)
- All 3 tabs render
- Eval grid loads 72 cards
- Approve a fixture photo → it appears in catalog
- Reject a fixture photo → it disappears from staging
- Edit a price → CSV + watches.ts updated

### Hosted admin smoke tests (post-Phase 2 of [hosted-admin-plan.md](hosted-admin-plan.md))
- Cloudflare Access blocks anonymous access
- Authenticated user sees the catalog
- Edit → staging commit → preview URL reflects change
- Promote → main updated → live site reflects change

**Tooling**: Playwright (free, npm). Visual regression via Playwright's built-in screenshot comparison (no Percy needed at this scale).

**Effort**: ~8-10 hours.

---

## Phase 4 — Evals (the new discipline)

This is where the "software factory" framing pays off. Evals are how you catch the things tests can't.

### Eval 1: Photo-vs-data correlation (LLM-judge)

The cross-mapped photo problem is real and recurring. Automate the check:

- **Input**: every catalog photo + its associated watch data (brand, model, reference, size, movement)
- **Judge**: Claude (Haiku 4.5 — fast, cheap) with vision
- **Prompt template**:
  > Below is a product photo and its claimed catalog data. Rate from 1-5 how confidently the photo depicts the claimed watch.
  > 5 = clear match (e.g., visible brand + dial style + size consistent)
  > 4 = likely match (e.g., correct brand + general model family, some details ambiguous)
  > 3 = ambiguous (could be the watch, could be a cousin)
  > 2 = likely mismatch (e.g., wrong size, wrong dial style)
  > 1 = clear mismatch (e.g., wrong brand, completely different watch)
  > Output JSON: `{"score": N, "reason": "..."}`
- **Output**: a report at `scripts/_photo-eval.json` listing every watch with score < 4, plus the model's reason
- **Cadence**: weekly cron via GitHub Actions, also runs on the staging branch before any "Promote to live" that touched photos
- **Cost**: ~$0.005/watch with Claude Haiku 4.5 = ~$0.36 to evaluate the full catalog. Weekly = ~$1.50/mo
- **Surfacing**: hosted admin shows a "⚠ Low confidence" chip on Eval Grid cards with score ≤ 3

### Eval 2: Background-removal quality (regression vs `rembg`)

Once Phase 3 of [hosted-admin-plan.md](hosted-admin-plan.md) ships (Cloudflare Workers AI for background removal), we need to confirm it's not worse than the local `rembg` baseline.

- **Reference set**: 10 watches across brands + dial colors + bracelet types, processed once with `rembg` + manual cleanup → frozen as the "gold standard"
- **Comparison**: same 10 source images run through Workers AI → pixel-diff vs gold standard + LLM-judge ("Is the AI output as clean as the reference?")
- **Threshold**: AI output must score ≥ 4/5 on 8/10 samples to be considered acceptable
- **When**: pre-Phase-3 acceptance test; re-run quarterly to catch model drift

### Eval 3: Site quality (Lighthouse CI)

- Performance budget: LCP < 2.5s, CLS < 0.1, TBT < 200ms
- SEO score ≥ 95
- Accessibility score ≥ 90
- **Tooling**: `treosh/lighthouse-ci-action` (free, GH Actions)
- **When**: on every PR + nightly against production

### Eval 4: Marketplace listing quality (Phase 5+ from hosted-admin-plan.md)

Once multi-channel publishing exists, evaluate each generated listing:

- **Chrono24 listing eval**: given the generated CSV row, does it satisfy Chrono24's required-fields list? Does the description read naturally?
- **eBay listing eval**: title length within limits, no forbidden words ("authentic" without proof, brand references in wrong fields)

This is meaningful when those channels are live; pre-build the harness now.

**Eval-stack effort**: ~6-8 hours for Eval 1 (the big one), 2-3 hours each for the rest.

---

## CI/CD wiring

### Per-commit (blocking, fast — under 3 minutes)
- `tsc --noEmit`
- `next lint`
- pytest (importer tests)
- Vitest (admin server tests)
- Schema.org validation on built pages
- Forbidden-terms scan
- `_redirects` target validation

### Per-PR (blocking, slower — up to 10 minutes)
- Playwright E2E suite (smoke flows)
- Lighthouse CI
- Sitemap-vs-routes diff against the PR preview deploy

### Nightly (informational, can fail without blocking)
- Photo-vs-data eval (LLM-judge) on full catalog
- Background-removal regression (when applicable)
- Lighthouse against production
- Broken-link crawl of production
- GSC API check: any new "Page indexing" warnings?

### Pre-promote (blocking, when hosted admin exists)
- Run all "Per-PR" checks against `catalog-staging`
- Run the photo eval on any watches with new images
- Block "Promote" if any blocking check fails; surface the failures in the admin UI

---

## Phased rollout

Each phase is independently shippable and demos as a milestone.

| Phase | Scope | Effort | Cost/mo |
|---|---|---|---|
| **1. Static + schema** | tsc/lint un-bypass, schema validator, forbidden-terms scan, sitemap diff | 4-6h | $0 |
| **2. Unit + integration** | pytest for importer, Vitest for admin server, round-trip tests for CSV editor | 6-8h | $0 |
| **3. E2E (Playwright)** | Public site smoke, local admin smoke, hosted admin smoke (post-host) | 8-10h | $0 |
| **4. Evals** | Photo-vs-data LLM-judge (the big one), bg-removal regression, Lighthouse | 6-8h core + ~$1.50/mo Claude API | $1.50 |
| **5. CI/CD wiring** | GitHub Actions for all of the above; admin gate on "Promote" | 4-6h | $0 |

**Total effort**: ~30-40 hours
**Total recurring cost**: ~$1.50/mo (just LLM calls for the photo eval)

GitHub Actions is free for public repos and generous for private (2000 min/mo). At this scale we'll use a small fraction.

---

## What to build first

If we're prioritizing impact/hour:

1. **Phase 1 (static + schema)** — the `returnFees` incident took ~3 Claude sessions and ~2 hours of human time to diagnose + fix + redirect-loop-cleanup. Schema validation would have caught it pre-deploy. Ship this first.
2. **Phase 4, Eval 1 only (photo correlation)** — the cross-map issue is the single most token-burning recurring problem. Even a noisy LLM eval that catches 70% of bad matches is hugely valuable; do this before Phase 2 if cross-maps are the bigger pain.
3. **Phase 2 (unit + integration)** — locks down the importer + admin tools so adding marketplace channels doesn't regress the core pipeline.
4. **Phase 3 (E2E)** — most valuable AFTER hosted admin ships, since hosted-admin is the surface most likely to break in subtle ways.
5. **Phase 5 (CI/CD wiring)** — assembly stage; only useful when there's enough below it to wire together.

---

## What this doesn't cover

- **Load testing** — site has tiny traffic; not worth it until that changes
- **Penetration testing** — Cloudflare Access is the auth boundary; further pentesting is overkill for this scale
- **Cross-browser visual regression beyond Playwright defaults** — Percy/Chromatic are great but $150-300/mo, unjustified at 72 watches
- **Generative testing / fuzz** — overkill for a static catalog
- **A/B testing infrastructure** — different concern; revisit if/when conversion optimization becomes a focus

Stay scoped. The goal is "no more `returnFees`-style fires," not "Google-scale test pyramid."

---

## Why this matters for the retainer

The hosted admin (`docs/hosted-admin-plan.md`) is the **production tool** for the client.
This testing/evals plan is the **engineering discipline** that lets the production tool ship faster with fewer regressions.

For a retainer, the pitch is:
- Each phase is a separate billable workstream with a concrete deliverable
- Each phase reduces the recurring "Claude diagnosing X" cost — the test layer pays itself back in saved investigation hours
- Together with the hosted admin, this is the difference between "Julio + Dario manually checking everything every release" and "the system tells us what to check before we ship"

The math: at ~$1.50/mo LLM cost + ~30-40 hours one-time build, you reach a state where every catalog change goes through automated checks that catch the categories of issue we've been finding the hard way.
