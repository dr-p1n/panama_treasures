#!/usr/bin/env python3
"""Check every JSON-LD block in the built site.

    npm run build && python3 scripts/validate-jsonld.py

Reads .next/server/app/**/*.html, parses each application/ld+json block and
checks the fields Google requires for the types this site emits. Exits non-zero
on the first set of problems, so it can gate a deploy.

Two rules are deliberate, not generic:
  - Offers inside a business's service catalogue (makesOffer / OfferCatalog)
    are exempt from price checks. "We buy gold" is not a priced listing.
  - Review and AggregateRating are treated as failures. The only review this
    shop can write about its own stock is its own, Google disallows that, and
    it was removed from every product page on 2026-09-22.
"""
import json, pathlib, re, sys, html, collections

root = pathlib.Path('.next/server/app')
BLOCK = re.compile(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', re.S)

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

problems = []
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
    for k, v in node.items():
        walk(v, page, f'{path}.{k}', parent_types + ((t,) if isinstance(t, str) else ()))

for f in sorted(root.rglob('*.html')):
    page = str(f.relative_to(root))
    if page.startswith(('admin', 'portal')):
        continue
    text = f.read_text(errors='ignore')
    blocks = BLOCK.findall(text)
    if not blocks:
        continue
    pages += 1
    for raw in blocks:
        raw = html.unescape(raw)
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as e:
            problems.append(f'{page}: unparseable JSON-LD ({e})')
            continue
        walk(data, page)

print(f'pages with JSON-LD: {pages}')
print('types emitted:', ', '.join(f'{t}×{n}' for t, n in counts.most_common(12)))
print()
if problems:
    print(f'PROBLEMS ({len(problems)}):')
    for p in problems[:40]:
        print('  -', p)
    sys.exit(1)
print('no missing required fields, no self-authored review markup')
