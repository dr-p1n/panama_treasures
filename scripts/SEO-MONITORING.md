# SEO Monitoring — setup checklist

Three layers, each free. Do them in order; the first two are one-time setup, the third is automated.

## 1. Google Search Console (one-time)

Tracks impressions, clicks, position, and indexing status for Google.

1. Go to https://search.google.com/search-console
2. Add property → **Domain** type → `panamatreasures.com`
3. Verify via DNS TXT record (Cloudflare Pages already controls DNS — add the TXT in the Cloudflare dashboard, not the registrar)
4. Once verified, **Sitemaps** → submit `https://panamatreasures.com/sitemap.xml`
5. **Settings → Email preferences** → enable all alerts (drops in clicks/impressions, manual actions, security issues)

What you'll see after a few days:
- `Performance` → keywords actually bringing impressions, average position, click-through rate
- `Coverage` → which pages indexed vs. excluded
- `Enhancements → Products` → status of the `Product` JSON-LD schema (this is where the warnings the user emailed about appear)

## 2. Bing Webmaster Tools (one-time)

DuckDuckGo, Yahoo, ChatGPT search and Ecosia all source from Bing's index. Bing is small but very fast to react to fixes.

1. Go to https://www.bing.com/webmasters
2. Sign in (free Microsoft account)
3. **Add a site** → `https://panamatreasures.com`
4. **Import from Google Search Console** (one-click, copies your verification + sitemap)
5. Submit sitemap manually if import skipped: `https://panamatreasures.com/sitemap.xml`
6. **URL Inspection → Submit URL** for the homepage and `/collection` to force-crawl

Bing's `IndexNow` integration also lets us push URL updates instantly, but we skip that for now.

## 3. Automated weekly rank check (set up; runs itself)

`scripts/rank-tracker.py` queries DDG and Bing for the keywords listed in `scripts/_keywords.json` and appends positions to `scripts/_rank-history.csv`.

**Trigger:**
- Automatically: every Monday at 13:00 UTC via `.github/workflows/rank-tracker.yml`
- Manually: GitHub repo → Actions tab → "Weekly keyword rank check" → "Run workflow"
- Locally: `python3 scripts/rank-tracker.py`

**Output**: `scripts/_rank-history.csv` (committed by the bot). Open it in a spreadsheet to chart trends per keyword.

**Adding/removing keywords**: edit `scripts/_keywords.json`. Categories are free-text but consistent buckets (`geo`, `brand`, `service`, `broad`) make filtering trends easier later.

**Limitations**:
- DDG and Bing rate-limit; the script uses 8–10s delays + retries. A 20-keyword × 2-engine run takes ~7–10 min.
- Google rank tracking needs a paid API (e.g. SerpAPI, $0 free tier 100/mo). Skipped for now — Search Console gives you the real Google positions for free, just for keywords that already bring impressions.

## What "good" looks like over time

Week 1 (now): most of our keywords are `not found` (>50). That's the baseline.

Weeks 2–4 after this push: expect to see positions appear for low-competition keywords first — `pre owned luxury watches panama`, `relojes preowned panama`, `compro oro panama`. These are long-tail and have less competition.

Months 2–3: brand+geo combos start appearing — `cartier panama`, `omega watches panama`. Position 30–50 first, then climbing.

Months 3–6: high-volume terms — `rolex panama city`, `luxury watches panama city`. These compete with established sites (Mercurio Joyeros, WatchEQ); ranking top-10 needs backlinks.

To accelerate:
- Get listed in Panama City business directories (free)
- Watch industry directories (Watchcharts, Watchrecon — submit consigned pieces)
- Instagram bio link → drive traffic (Google rewards real visitors)
- Add a blog/guides section (`/resources` is the placeholder; needs real content)
