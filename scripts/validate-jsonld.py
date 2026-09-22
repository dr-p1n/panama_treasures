#!/usr/bin/env python3
"""Check every JSON-LD block in the built site.

    npm run build && python3 scripts/validate-jsonld.py

Reads .next/server/app/**/*.html, parses each application/ld+json block and
checks the fields Google requires for the types this site emits. Exits non-zero
on the first set of problems, so it can gate a deploy.

Four rules are deliberate, not generic:
  - Offers inside a business's service catalogue (makesOffer / OfferCatalog)
    are exempt from price checks. "We buy gold" is not a priced listing.
  - Review and AggregateRating are treated as failures. The only review this
    shop can write about its own stock is its own, Google disallows that, and
    it was removed from every product page on 2026-09-22.
  - Every own-domain image URL must exist in public/. The JewelryStore schema
    pointed at /storefront.jpg for months; the file has never existed.
  - Every indexable page must carry a page-level entity (WebPage or a subtype).
    Pages that set robots noindex are skipped — structured data on a page
    Google will not index is decoration.
"""
import json, pathlib, re, sys, html, collections

SITE_URL = 'https://panamatreasures.com'

root = pathlib.Path('.next/server/app')
# Attribute order differs between the local build output and the minified
# production HTML, so match the type anywhere in the tag rather than first.
BLOCK = re.compile(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', re.S)

REQUIRED = {
    'Product': ['name', 'image'],
    'Offer': ['price', 'priceCurrency', 'availability'],
    'Article': ['headline', 'datePublished', 'author', 'image'],
    'BreadcrumbList': ['itemListElement'],
    'ItemList': ['itemListElement'],
    'Service': ['name', 'provider'],
    'JewelryStore': ['name', 'address'],
    'Organization': ['name'],
    'WebPage': ['name'],
    'HowTo': ['name', 'step'],
}
SKIP_REF = lambda node: set(node.keys()) <= {'@id', '@type'}

PAGE_TYPES = {
    'WebPage', 'ItemPage', 'CollectionPage', 'AboutPage', 'ContactPage',
    'ProfilePage', 'SearchResultsPage', 'CheckoutPage', 'FAQPage',
}
PUBLIC = pathlib.Path('public')

problems = []
missing_images = set()
counts = collections.Counter()
pages = 0

def walk(node, page, path='$', parent_types=()):
    if isinstance(node, list):
        for i, item in enumerate(node):
            walk(item, page, f'{path}[{i}]', parent_types)
        return
    if not isinstance(node, dict):
        return
    t = node.get('@type')
    if isinstance(t, str):
        counts[t] += 1
        # An Offer inside a business's service catalogue (makesOffer /
        # OfferCatalog) has no price by nature — "we buy gold" is not a priced
        # listing. Google's merchant-listing requirements do not apply there.
        in_catalogue = 'makesOffer' in path or 'OfferCatalog' in parent_types
        if t in REQUIRED and not SKIP_REF(node) and not (t in ('Offer', 'Product') and in_catalogue):
            for field in REQUIRED[t]:
                if field not in node:
                    problems.append(f'{page}: {t} at {path} missing "{field}"')
        if t in ('Review', 'AggregateRating'):
            problems.append(f'{page}: {t} at {path} — self-authored review markup is back')
    # Any own-domain asset named in the graph has to be a file that exists.
    for key in ('url', 'contentUrl', 'image', 'logo'):
        value = node.get(key)
        for candidate in (value if isinstance(value, list) else [value]):
            if not isinstance(candidate, str):
                continue
            if not candidate.startswith(SITE_URL):
                continue
            rel = candidate[len(SITE_URL):].split('?')[0].lstrip('/')
            if not rel or '.' not in rel.rsplit('/', 1)[-1]:
                continue  # a page URL, not an asset
            if not (PUBLIC / rel).exists():
                missing_images.add(f'{page}: {key} -> /{rel} does not exist in public/')

    for k, v in node.items():
        walk(v, page, f'{path}.{k}', parent_types + ((t,) if isinstance(t, str) else ()))

def collect_types(node, acc=None):
    acc = set() if acc is None else acc
    if isinstance(node, list):
        for item in node:
            collect_types(item, acc)
    elif isinstance(node, dict):
        t = node.get('@type')
        if isinstance(t, str):
            acc.add(t)
        for v in node.values():
            collect_types(v, acc)
    return acc


for f in sorted(root.rglob('*.html')):
    page = str(f.relative_to(root))
    if page.startswith(('admin', 'portal')):
        continue
    text = f.read_text(errors='ignore')
    blocks = BLOCK.findall(text)
    noindex = 'name="robots" content="noindex' in text
    if not blocks:
        if not noindex:
            problems.append(f'{page}: indexable page with no JSON-LD at all')
        continue
    pages += 1
    page_types = set()
    for raw in blocks:
        raw = html.unescape(raw)
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as e:
            problems.append(f'{page}: unparseable JSON-LD ({e})')
            continue
        walk(data, page)
        page_types |= collect_types(data)

    if not noindex and not (page_types & PAGE_TYPES):
        problems.append(f'{page}: no page-level entity ({", ".join(sorted(page_types)) or "nothing"})')

SITE_URL_NOTE = SITE_URL
print(f'pages with JSON-LD: {pages}')
print('types emitted:', ', '.join(f'{t}×{n}' for t, n in counts.most_common(12)))
print()
problems.extend(sorted(missing_images))
if problems:
    print(f'PROBLEMS ({len(problems)}):')
    for p in problems[:40]:
        print('  -', p)
    sys.exit(1)
print('no missing required fields, no self-authored review markup')
