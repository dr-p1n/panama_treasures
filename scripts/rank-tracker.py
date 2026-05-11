#!/usr/bin/env python3
"""
Weekly keyword rank tracker for panamatreasures.com.

Reads scripts/_keywords.json, queries each engine (DuckDuckGo HTML by default),
finds the position of the target domain in the top 50 results, and appends a
row to scripts/_rank-history.csv.

Designed to be run from GitHub Actions on a weekly cron. The CSV grows over
time and is committed to the repo so trends are versioned.

Usage:
    python3 scripts/rank-tracker.py [--config path] [--dry-run]
"""
import argparse
import csv
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote_plus

try:
    import urllib.request
    import urllib.error
except ImportError:
    print('FATAL: urllib not available', file=sys.stderr)
    sys.exit(1)

REPO = Path(__file__).resolve().parent.parent
CONFIG_PATH = REPO / 'scripts' / '_keywords.json'
HISTORY_PATH = REPO / 'scripts' / '_rank-history.csv'
USER_AGENT = (
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) '
    'AppleWebKit/537.36 (KHTML, like Gecko) '
    'Chrome/120.0.0.0 Safari/537.36'
)
TOP_N = 50


def fetch(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9,es;q=0.8'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode('utf-8', errors='replace')


def fetch_with_retry(url: str, max_retries: int = 3) -> str:
    """Fetch with exponential backoff for rate-limit responses (403/429)."""
    last_err = None
    for attempt in range(max_retries):
        try:
            return fetch(url)
        except urllib.error.HTTPError as e:
            last_err = e
            if e.code in (403, 429):
                wait = (attempt + 1) * 15  # 15s, 30s, 45s
                print(f'    rate-limited ({e.code}), backing off {wait}s', file=sys.stderr)
                time.sleep(wait)
                continue
            raise
        except Exception as e:
            last_err = e
            time.sleep(5)
    if last_err:
        raise last_err
    return ''


def search_duckduckgo(query: str) -> list[str]:
    """Return ordered list of result URLs from DuckDuckGo HTML version."""
    url = f'https://html.duckduckgo.com/html/?q={quote_plus(query)}'
    try:
        html = fetch_with_retry(url)
    except urllib.error.HTTPError as e:
        print(f'  DDG HTTP {e.code} for {query!r}', file=sys.stderr)
        return []
    except Exception as e:
        print(f'  DDG error for {query!r}: {e}', file=sys.stderr)
        return []

    # DDG HTML wraps each result link in <a class="result__a" href="...">
    # Extract hrefs in order.
    raw = re.findall(r'<a[^>]+class="result__a"[^>]+href="([^"]+)"', html)
    # DDG sometimes returns redirector links like //duckduckgo.com/l/?uddg=URL&...
    cleaned = []
    for href in raw:
        if href.startswith('//duckduckgo.com/l/'):
            m = re.search(r'uddg=([^&]+)', href)
            if m:
                import urllib.parse
                cleaned.append(urllib.parse.unquote(m.group(1)))
                continue
        if href.startswith('http://') or href.startswith('https://'):
            cleaned.append(href)
    return cleaned[:TOP_N]


def search_bing(query: str) -> list[str]:
    """Return ordered list of result URLs from Bing HTML."""
    url = f'https://www.bing.com/search?q={quote_plus(query)}&count=50'
    try:
        html = fetch_with_retry(url)
    except urllib.error.HTTPError as e:
        print(f'  Bing HTTP {e.code} for {query!r}', file=sys.stderr)
        return []
    except Exception as e:
        print(f'  Bing error for {query!r}: {e}', file=sys.stderr)
        return []

    # Bing wraps result links in <h2><a href="..."> within <li class="b_algo">
    raw = re.findall(r'<li class="b_algo"[^>]*>.*?<h2><a[^>]+href="([^"]+)"', html, re.DOTALL)
    cleaned = [u for u in raw if u.startswith('http://') or u.startswith('https://')]
    return cleaned[:TOP_N]


def find_domain_position(results: list[str], domain: str) -> tuple[int | None, str]:
    """Return (1-indexed position, matching url) or (None, '')."""
    domain = domain.lower().lstrip('www.')
    for i, u in enumerate(results, 1):
        if domain in u.lower():
            return i, u
    return None, ''


def append_row(row: dict) -> None:
    file_exists = HISTORY_PATH.exists()
    with HISTORY_PATH.open('a', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(
            f,
            fieldnames=['date', 'engine', 'category', 'lang', 'query', 'position', 'url'],
        )
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--config', default=str(CONFIG_PATH))
    ap.add_argument('--dry-run', action='store_true', help='print results, don\'t write CSV')
    ap.add_argument('--delay', type=float, default=8.0, help='seconds between queries (DDG/Bing rate-limit aggressively)')
    args = ap.parse_args()

    cfg = json.loads(Path(args.config).read_text(encoding='utf-8'))
    domain = cfg['domain']
    engines = cfg.get('engines', ['duckduckgo'])
    keywords = cfg['keywords']

    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    summary = {'found': 0, 'not_found': 0, 'errors': 0}

    print(f'# Rank check for {domain} on {today}')
    print(f'  {len(keywords)} keywords x {len(engines)} engines')
    print('')

    for kw in keywords:
        for engine in engines:
            query = kw['query']
            if engine == 'duckduckgo':
                results = search_duckduckgo(query)
            elif engine == 'bing':
                results = search_bing(query)
            else:
                print(f'  SKIP unknown engine: {engine}', file=sys.stderr)
                continue

            if not results:
                summary['errors'] += 1
                pos, url = None, ''
                pos_str = 'ERROR'
            else:
                pos, url = find_domain_position(results, domain)
                if pos is None:
                    summary['not_found'] += 1
                    pos_str = '-'
                else:
                    summary['found'] += 1
                    pos_str = str(pos)

            row = {
                'date': today,
                'engine': engine,
                'category': kw.get('category', ''),
                'lang': kw.get('lang', ''),
                'query': query,
                'position': pos if pos is not None else '',
                'url': url,
            }
            print(f'  [{engine}] {pos_str:>5}  {query}  {url[:80]}')

            if not args.dry_run:
                append_row(row)
            time.sleep(args.delay)  # be polite to DDG

    print('')
    print(f'Summary: {summary["found"]} ranked, {summary["not_found"]} unranked, {summary["errors"]} errors')


if __name__ == '__main__':
    main()
