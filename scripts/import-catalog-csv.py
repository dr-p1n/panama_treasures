#!/usr/bin/env python3
"""
CSV importer: catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29 -> src/data/watches.ts

Reads the new CSV and regenerates the watches array. Preserves the existing
image paths for slugs that already exist in src/data/watches.ts so we don't
clobber real photos with placeholders.

Usage:
    python3 scripts/import-catalog-csv.py [path-to-csv]
"""
import csv
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DEFAULT_CSV = REPO / 'catalogo mayo' / 'CATALOGO RELOJES(Hoja1)Abril29'
OUTPUT_PATH = REPO / 'src' / 'data' / 'watches.ts'
CATALOG_PHOTO_DIR = REPO / 'public' / 'images' / 'watches' / 'catalog'
STATUS_OVERRIDES_PATH = REPO / 'scripts' / '_status-overrides.json'
IMPORT_REPORT_PATH = REPO / 'scripts' / '_import-report.json'
CORRECTIONS_PATH = REPO / 'scripts' / '_catalog-corrections.json'
CORRECTABLE_FIELDS = {'model'}
REDIRECTS_PATH = REPO / 'public' / '_redirects'
NEXT_CONFIG_PATH = REPO / 'next.config.mjs'
REDIRECTS_BEGIN = '# === managed by scripts/import-catalog-csv.py ==='
REDIRECTS_END = '# === end managed block ==='
NEXT_CONFIG_BEGIN = '// BEGIN catalog tombstones (mirror of public/_redirects managed block)'
NEXT_CONFIG_END = '// END catalog tombstones'

FEATURED_REFS = {
    '216570',     # Rolex Explorer II
    '2935',       # Cartier Santos
    '1803',       # Rolex Daydate
    '116234',     # Rolex Datejust
    '116660',     # Rolex Deepsea
    '1675',       # Rolex GMT-Master
}

# Brands omitted from the canonical April PDF (luxury-only catalog). The CSV
# may still list them — importer filters them out so the site matches the PDF.
EXCLUDED_BRANDS = {
    'BULOVA',
    'CITIZEN',
    'EDOX',
    'SEIKO',
    'TISSOT',
    'VICTORINOX',
}

BRAND_DISPLAY = {
    'BAUME & MERCIER': 'Baume & Mercier',
    'BLANCPAIN': 'Blancpain',
    'BULOVA': 'Bulova',
    'BVLGARI': 'Bvlgari',
    'CARTIER': 'Cartier',
    'CHARRIOL': 'Charriol',
    'CITIZEN': 'Citizen',
    'CONCORD': 'Concord',
    'CORUM': 'Corum',
    'EBEL': 'Ebel',
    'EDOX': 'Edox',
    'FREDERIQUE CONSTANT': 'Frederique Constant',
    'GIRARD PERREGAUX': 'Girard Perregaux',
    'HAMILTON': 'Hamilton',
    'HUBLOT': 'Hublot',
    'IWC': 'IWC',
    'LONGINES': 'Longines',
    'MIDO': 'Mido',
    'MONTBLANC': 'Montblanc',
    'MOVADO': 'Movado',
    'OMEGA': 'Omega',
    'ORIS': 'Oris',
    'ROLEX': 'Rolex',
    'SEIKO': 'Seiko',
    'TAG HEUER': 'TAG Heuer',
    'TISSOT': 'Tissot',
    'TUDOR': 'Tudor',
    'VICTORINOX': 'Victorinox',
}


def kebab(s: str) -> str:
    s = s.lower()
    s = re.sub(r'[^a-z0-9]+', '-', s)
    return s.strip('-')


def brand_landing_slug(brand: str) -> str:
    """Slug for the /watches/<brand> landing page. Mirrors the route's
    brandToSlug (src/app/watches/[brand]): '&' -> 'and' (kebab drops it),
    so 'Baume & Mercier' -> 'baume-and-mercier', not 'baume-mercier'."""
    s = brand.lower().replace('&', 'and')
    s = re.sub(r'[^a-z0-9]+', '-', s)
    return s.strip('-')


def parse_price(s: str) -> float:
    """Strip $ , spaces, return float. Empty -> 0."""
    if not s:
        return 0.0
    cleaned = re.sub(r'[^\d.]', '', s)
    try:
        return float(cleaned)
    except ValueError:
        return 0.0


def load_existing_images(ts_path: Path) -> dict:
    """Parse the current watches.ts to extract slug -> images mapping."""
    if not ts_path.exists():
        return {}
    text = ts_path.read_text(encoding='utf-8')
    mapping = {}
    # Match `{ ... slug: "x", ... images: [...], ... }` blocks
    obj_pattern = re.compile(
        r'\{\s*id:\s*"[^"]+",\s*slug:\s*"([^"]+)",.*?images:\s*(\[[^\]]*\])',
        re.DOTALL,
    )
    for m in obj_pattern.finditer(text):
        slug = m.group(1)
        images_raw = m.group(2)
        # Extract quoted strings from the array
        imgs = re.findall(r'"([^"]+)"', images_raw)
        mapping[slug] = imgs
    return mapping


def ref_key(brand: str, reference: str) -> tuple:
    """Normalised (brand, reference) identity for a physical watch.

    A watch's slug is brand + model + reference, so renaming the model — or
    fixing a typo in the reference — produces a new slug and orphans the photo
    that is filed under the old one. The reference is the closest thing the
    catalog has to a stable identifier, so photos are looked up by this key as
    well as by slug.
    """
    return (
        re.sub(r'[^a-z0-9]', '', (brand or '').lower()),
        re.sub(r'[^a-z0-9]', '', (reference or '').lower()),
    )


def load_existing_by_ref(ts_path: Path) -> dict:
    """Parse watches.ts into (brand, reference) -> [(slug, model, images)].

    Values are lists because a reference is not guaranteed unique — several
    watches legitimately share one (three Longines Conquest L3.659.4 in the
    August catalog), and blank references are shared by many. Callers must
    decide what to do with an ambiguous match rather than taking the first.
    """
    if not ts_path.exists():
        return {}
    text = ts_path.read_text(encoding='utf-8')
    mapping = {}
    obj_pattern = re.compile(
        r'\{\s*id:\s*"[^"]+",\s*slug:\s*"([^"]+)",\s*brand:\s*"([^"]*)",\s*'
        r'model:\s*"([^"]*)",\s*reference:\s*"([^"]*)".*?images:\s*(\[[^\]]*\])',
        re.DOTALL,
    )
    for m in obj_pattern.finditer(text):
        slug, brand, model, reference, images_raw = m.groups()
        imgs = re.findall(r'"([^"]+)"', images_raw)
        mapping.setdefault(ref_key(brand, reference), []).append((slug, model, imgs))
    return mapping


def load_existing_brands(ts_path: Path) -> dict:
    """Parse the current watches.ts to extract slug -> brand mapping.

    Used to derive the redirect target when a slug is removed from the catalog —
    we point /product/<slug> at /watches/<brand-kebab>.
    """
    if not ts_path.exists():
        return {}
    text = ts_path.read_text(encoding='utf-8')
    mapping = {}
    obj_pattern = re.compile(
        r'\{\s*id:\s*"[^"]+",\s*slug:\s*"([^"]+)",\s*brand:\s*"([^"]+)"',
        re.DOTALL,
    )
    for m in obj_pattern.finditer(text):
        mapping[m.group(1)] = m.group(2)
    return mapping


def sync_product_redirects(removed_slugs: set, added_slugs: set, old_brands: dict, redirects_path: Path, available_brand_slugs: set, renamed_slugs: dict = None):
    """Maintain the managed block in public/_redirects.

    - For each removed slug: add `/product/<slug> /watches/<brand-kebab> 301`
      if not already present (target brand derived from old watches.ts).
    - For each added slug (slug came back): drop its entry from the block.
    - Anything else inside the block is preserved as-is (tombstones for slugs
      removed before this mechanism existed, like rolex-datejust-16000).

    `renamed_slugs` maps old slug -> new slug for watches that only changed
    name. A rename is not a removal: the piece is still for sale, so its old
    URL should land on the same watch rather than on a brand listing the
    visitor then has to search.
    """
    renamed_slugs = renamed_slugs or {}
    if not redirects_path.exists():
        print(f'WARN: {redirects_path} missing; skipping redirect sync')
        return

    text = redirects_path.read_text(encoding='utf-8')
    if REDIRECTS_BEGIN not in text or REDIRECTS_END not in text:
        print(f'WARN: managed-block sentinels missing in {redirects_path.name}; skipping redirect sync')
        return

    head, _, rest = text.partition(REDIRECTS_BEGIN)
    middle, _, tail = rest.partition(REDIRECTS_END)

    # Parse existing managed-block lines: keep comments, parse redirect lines.
    existing_entries = {}  # source_slug -> full line
    preserved_comments = []  # non-redirect lines inside the block
    for raw in middle.splitlines():
        line = raw.rstrip()
        if not line.strip() or line.lstrip().startswith('#'):
            preserved_comments.append(line)
            continue
        m = re.match(r'^/product/([^\s]+)\s+', line)
        if m:
            existing_entries[m.group(1)] = line
        else:
            # Unrecognized line inside the block — preserve it
            preserved_comments.append(line)

    changed = False

    # Drop entries for slugs that came back
    for slug in sorted(added_slugs):
        if slug in existing_entries:
            del existing_entries[slug]
            print(f'  redirect: dropped /product/{slug} (slug returned to catalog)')
            changed = True

    # Add entries for newly removed slugs
    for slug in sorted(removed_slugs):
        if slug in existing_entries:
            continue
        if slug in renamed_slugs:
            # Same watch, new name — send the old URL to its new page.
            target = f'/product/{renamed_slugs[slug]}'
        else:
            brand = old_brands.get(slug)
            if brand:
                bslug = brand_landing_slug(brand)
                # Only point at a brand page that still exists (brand has >=1
                # Available piece); a fully-removed brand has no /watches/<brand>
                # page, so fall back to /collection rather than redirect into a 404.
                target = f'/watches/{bslug}' if bslug in available_brand_slugs else '/collection'
            else:
                target = '/collection'
        print(f'  redirect: added /product/{slug} -> {target}')
        existing_entries[slug] = f'/product/{slug} {target} 301'
        changed = True

    if not changed:
        return

    # Rebuild block: preserved comments first, then entries sorted alphabetically
    new_lines = list(preserved_comments)
    for slug in sorted(existing_entries):
        new_lines.append(existing_entries[slug])
    new_middle = '\n'.join(new_lines)
    # Preserve leading/trailing newlines around the sentinels
    if not new_middle.startswith('\n'):
        new_middle = '\n' + new_middle
    if not new_middle.endswith('\n'):
        new_middle = new_middle + '\n'

    new_text = f'{head}{REDIRECTS_BEGIN}{new_middle}{REDIRECTS_END}{tail}'
    redirects_path.write_text(new_text, encoding='utf-8')
    print(f'Wrote {redirects_path}')


def sync_next_config_redirects(redirects_path: Path, next_config_path: Path):
    """Mirror public/_redirects' managed block into next.config.mjs.

    On Cloudflare Pages with next-on-pages, _routes.json sends every request
    through the Worker, so the static _redirects file is NOT consulted. The
    redirects in next.config.mjs are the ones that actually fire — keep them
    in sync.
    """
    if not redirects_path.exists() or not next_config_path.exists():
        print(f'WARN: redirects or next.config missing; skipping next.config sync')
        return

    # Parse managed-block entries from _redirects
    text = redirects_path.read_text(encoding='utf-8')
    if REDIRECTS_BEGIN not in text or REDIRECTS_END not in text:
        return
    _, _, rest = text.partition(REDIRECTS_BEGIN)
    middle, _, _ = rest.partition(REDIRECTS_END)
    entries = []
    for line in middle.splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        m = re.match(r'^(\S+)\s+(\S+)\s+301\b', line)
        if m:
            entries.append((m.group(1), m.group(2)))

    # Rewrite next.config.mjs block
    cfg = next_config_path.read_text(encoding='utf-8')
    if NEXT_CONFIG_BEGIN not in cfg or NEXT_CONFIG_END not in cfg:
        print(f'WARN: tombstone markers missing in {next_config_path.name}; skipping')
        return

    head, _, rest = cfg.partition(NEXT_CONFIG_BEGIN)
    _, _, tail = rest.partition(NEXT_CONFIG_END)

    # Detect leading indentation from the head (the line where BEGIN marker sits)
    head_lines = head.splitlines()
    indent = ''
    if head_lines:
        last = head_lines[-1]
        indent = last[:len(last) - len(last.lstrip())]

    new_lines = [NEXT_CONFIG_BEGIN]
    for src, dst in sorted(entries):
        new_lines.append(f"{indent}{{ source: '{src}', destination: '{dst}', permanent: true }},")
    new_lines.append(f'{indent}{NEXT_CONFIG_END}')
    new_block = '\n'.join(new_lines)

    new_cfg = f'{head}{new_block}{tail}'
    if new_cfg != cfg:
        next_config_path.write_text(new_cfg, encoding='utf-8')
        print(f'Wrote {next_config_path} ({len(entries)} tombstones)')


def load_status_overrides() -> dict:
    """slug -> 'Sold' | 'Reserved' | 'Available'. Empty dict if file missing."""
    if not STATUS_OVERRIDES_PATH.exists():
        return {}
    try:
        data = json.loads(STATUS_OVERRIDES_PATH.read_text(encoding='utf-8'))
    except json.JSONDecodeError as e:
        print(f'WARN: status overrides file unparseable: {e}')
        return {}
    return data.get('overrides', {})


def load_corrections() -> dict:
    """(brand, reference) -> {field: value}, from _catalog-corrections.json.

    The client's sheet is authoritative about what is in stock and what it
    costs, but it can be plainly wrong about what a watch *is* — and a wrong
    model name comes back every month unless the correction outlives the
    import. Keyed on brand + reference because that identifies the piece
    across a renaming.
    """
    if not CORRECTIONS_PATH.exists():
        return {}
    try:
        data = json.loads(CORRECTIONS_PATH.read_text(encoding='utf-8'))
    except json.JSONDecodeError as e:
        print(f'WARN: corrections file unparseable: {e}')
        return {}
    out = {}
    for entry in data.get('corrections', []):
        fields = {k: v for k, v in entry.items()
                  if k in CORRECTABLE_FIELDS and v not in (None, '')}
        if fields:
            out[ref_key(entry.get('brand', ''), entry.get('reference', ''))] = fields
    return out


def build_watches(csv_path: Path, existing_images: dict, status_overrides: dict,
                  existing_by_ref: dict = None, corrections: dict = None):
    watches = []
    used_slugs = set()
    skipped_no_model = 0
    skipped_price_range = 0
    skipped_excluded_brand = 0
    existing_by_ref = existing_by_ref or {}
    corrections = corrections or {}
    needs_photo = []   # excluded from the site, but reported — see below
    renamed = []       # same reference, different model name — confirm these
    corrected = []     # sheet overruled by _catalog-corrections.json

    with csv_path.open('r', encoding='utf-8', newline='') as f:
        reader = csv.reader(f)
        rows = list(reader)

    if not rows:
        return watches

    # Header row 0: Marca, Referencia, Modelo, Size (MM), Movement, Caja, Papeles, Precio
    for row in rows[1:]:
        if len(row) < 8:
            continue
        raw_brand = (row[0] or '').strip()
        if not raw_brand:
            continue
        if raw_brand.upper() in EXCLUDED_BRANDS:
            skipped_excluded_brand += 1
            continue
        reference = (row[1] or '').strip()
        # The sheet writes "no reference" three different ways: empty, the
        # literal text "N/A", and a reference with a stray internal space
        # ("1920 1", " L4.918.1"). All three used to reach the slug builder
        # verbatim, so a piece could change URL — and lose its photo — purely
        # because someone typed N/A this month.
        if reference.upper() in ('N/A', 'NA', 'N.A.', '-'):
            reference = ''
        reference = re.sub(r'\s+', '', reference)
        model = (row[2] or '').strip()
        if not model:
            skipped_no_model += 1
            continue

        price = parse_price(row[7])
        if price < 50 or price > 50000:
            skipped_price_range += 1
            continue

        brand = BRAND_DISPLAY.get(raw_brand.upper(), raw_brand.title())

        # Applied before the slug is built, so a corrected name produces the
        # right URL rather than showing up as a rename on the next run.
        fix = corrections.get(ref_key(brand, reference))
        if fix and 'model' in fix and fix['model'] != model:
            corrected.append({
                'brand': brand,
                'reference': reference,
                'field': 'model',
                'sheet_said': model,
                'corrected_to': fix['model'],
            })
            model = fix['model']

        # Case size
        size_str = (row[3] or '').strip()
        try:
            size_raw = float(size_str.replace(',', '.'))
            size = round(size_raw, 1)
            if size == int(size):
                size = int(size)
        except (TypeError, ValueError):
            size = 0

        movement_raw = (row[4] or '').strip()
        movement = movement_raw if movement_raw in ('Automatic', 'Quartz', 'Mechanic') else 'Quartz'

        has_box = (row[5] or '').strip().upper() == 'SI'
        has_papers = (row[6] or '').strip().upper() == 'SI'

        # Slug
        parts = [kebab(brand), kebab(model)]
        if reference:
            parts.append(kebab(reference))
        slug = '-'.join(p for p in parts if p)
        base_slug = slug
        counter = 2
        while slug in used_slugs:
            slug = f'{base_slug}-{counter}'
            counter += 1
        used_slugs.add(slug)

        idx = len(watches) + 1
        watch_id = f'pt-{idx:03d}'

        # Photo selection priority:
        #   1. /public/images/watches/catalog/<slug>.png exists on disk (real photo)
        #   2. existing watches.ts entry pointed at something else that ALSO still
        #      exists on disk (e.g. a JPG variant or external URL)
        #   3. brand placeholder SVG
        # Critical: never trust a watches.ts path that has been deleted from disk —
        # that's the bug that lets bad photos linger after manual cleanup.
        public_dir = REPO / 'public'

        def on_disk_only(paths):
            """Keep external URLs; keep local paths only if the file still exists."""
            keep = []
            for img in paths:
                if img.startswith('http://') or img.startswith('https://'):
                    keep.append(img)
                elif (public_dir / img.lstrip('/')).exists():
                    keep.append(img)
            return keep

        catalog_png = CATALOG_PHOTO_DIR / f'{slug}.png'
        if catalog_png.exists():
            images = [f'/images/watches/catalog/{slug}.png']
        else:
            images = on_disk_only(existing_images.get(slug, []))

        # Step 3: the slug did not resolve, so fall back to the watch's identity
        # rather than its URL. A model rename or a corrected reference changes
        # the slug but not the piece, and without this the photo is orphaned and
        # the watch is dropped further down as "no real photo".
        if not images:
            candidates = existing_by_ref.get(ref_key(brand, reference), [])
            # A blank reference is not an identity — many watches share one — so
            # only trust it when exactly one candidate carries it.
            if len(candidates) == 1:
                old_slug, old_model, old_imgs = candidates[0]
                recovered = on_disk_only(old_imgs)
                if recovered:
                    images = recovered
                    if kebab(old_model) != kebab(model):
                        # Same reference, different model name. Usually a rename;
                        # occasionally a real conflict (CAZ1010 is "Carrera
                        # Calibre 8 GMT" on the site and "Formula 1" in the
                        # August sheet — different families, so one is wrong).
                        # Take the photo, but never let the disagreement pass
                        # unrecorded.
                        renamed.append({
                            'reference': reference,
                            'brand': brand,
                            'was_model': old_model,
                            'now_model': model,
                            'was_slug': old_slug,
                            'now_slug': slug,
                            'priceUsd': int(round(price)),
                            'photo_carried_over': recovered[0],
                        })

        if not images:
            images = [f'/images/watches/placeholder-{kebab(brand)}.svg']

        featured = reference in FEATURED_REFS

        # If a watch only has a brand-placeholder image (no real photo on disk
        # or in the existing data), drop it from the data entirely so it never
        # appears anywhere on the site. Will be re-imported automatically the
        # moment a real photo lands at /public/images/watches/catalog/<slug>.png.
        # Override file always wins (so the user can force a piece live with a
        # placeholder image if they really want to).
        only_placeholder = all('placeholder-' in img for img in images)

        if slug in status_overrides:
            status = status_overrides[slug]
            if status not in ('Available', 'Sold', 'Reserved'):
                status = 'Available'
        elif only_placeholder:
            # Excluded from the site — a listing with no photo is worse than no
            # listing — but recorded, not merely counted. This used to be the
            # single most expensive silent failure in the pipeline: the August
            # catalog loses 19 of 72 watches here, and the only trace was the
            # number at the end of the run.
            needs_photo.append({
                'brand': brand,
                'model': model,
                'reference': reference,
                'priceUsd': int(round(price)),
                'expected_photo': f'public/images/watches/catalog/{slug}.png',
            })
            used_slugs.discard(slug)  # free the slug since the entry won't be added
            continue
        else:
            status = 'Available'

        if status != 'Available':
            featured = False

        watches.append({
            'id': watch_id,
            'slug': slug,
            'brand': brand,
            'model': model,
            'reference': reference,
            'movement': movement,
            'caseSizeMm': size,
            'priceUsd': int(round(price)),
            'hasBox': has_box,
            'hasPapers': has_papers,
            'images': images,
            'status': status,
            'featured': featured,
        })

    print(f'Skipped (no model): {skipped_no_model}')
    print(f'Skipped (price out of range): {skipped_price_range}')
    print(f'Skipped (excluded brand): {skipped_excluded_brand}')

    if corrected:
        print(f'\nCorrections applied over the sheet ({len(corrected)}):')
        for c in corrected:
            print(f"  {c['brand']} {c['reference']}: {c['field']} "
                  f"{c['sheet_said']!r} -> {c['corrected_to']!r}")

    if renamed:
        print(f'\nSame reference, different model name — confirm these ({len(renamed)}):')
        for r in renamed:
            print(f"  {r['brand']} {r['reference'] or '(no ref)'}: "
                  f"{r['was_model']!r} -> {r['now_model']!r}  "
                  f"(kept photo {r['photo_carried_over']})")

    if needs_photo:
        total = sum(r['priceUsd'] for r in needs_photo)
        print(f'\nEXCLUDED — no photo ({len(needs_photo)}, ${total:,}):')
        for r in sorted(needs_photo, key=lambda r: -r['priceUsd']):
            print(f"  ${r['priceUsd']:>8,}  {r['brand']} {r['model']} "
                  f"[{r['reference'] or 'no ref'}] -> needs {r['expected_photo']}")

    return watches, needs_photo, renamed, corrected


def ts_value(v):
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, list):
        inner = ', '.join(ts_value(x) for x in v)
        return f'[{inner}]'
    return json.dumps(v, ensure_ascii=False)


def emit_ts(watches) -> str:
    lines = []
    lines.append('// AUTO-GENERATED by scripts/import-catalog-csv.py.')
    lines.append('// Hand edits to the `watches` array will be overwritten on next import.')
    lines.append('// Hand-written helpers below the array are safe to edit.')
    lines.append('')
    lines.append('export interface Watch {')
    lines.append('  id: string;')
    lines.append('  slug: string;')
    lines.append('  brand: string;')
    lines.append('  model: string;')
    lines.append('  reference: string;')
    lines.append('  year?: number;')
    lines.append("  condition?: 'Mint' | 'Excellent' | 'Good';")
    lines.append("  movement: 'Automatic' | 'Quartz' | 'Mechanic';")
    lines.append('  caseSizeMm: number;')
    lines.append('  priceUsd: number;')
    lines.append('  hasBox: boolean;')
    lines.append('  hasPapers: boolean;')
    lines.append('  descriptionEs?: string;')
    lines.append('  descriptionEn?: string;')
    lines.append('  images: string[];')
    lines.append("  category?: 'Sport' | 'Dress' | 'Vintage' | 'Complication';")
    lines.append("  status: 'Available' | 'Sold' | 'Reserved';")
    lines.append('  featured?: boolean;')
    lines.append('}')
    lines.append('')
    lines.append('export const watches: Watch[] = [')

    key_order = [
        'id', 'slug', 'brand', 'model', 'reference', 'movement', 'caseSizeMm',
        'priceUsd', 'hasBox', 'hasPapers', 'images', 'status', 'featured',
    ]
    for w in watches:
        lines.append('  {')
        for k in key_order:
            if k not in w:
                continue
            v = w[k]
            if k == 'featured' and v is False:
                continue
            if k == 'status':
                lines.append(f"    status: '{v}',")
            elif k == 'movement':
                lines.append(f"    movement: '{v}',")
            else:
                lines.append(f'    {k}: {ts_value(v)},')
        lines.append('  },')
    lines.append('];')
    lines.append('')
    lines.append('export function getFeaturedWatches(): Watch[] {')
    lines.append("  // Pick the highest-priced Available piece per brand, prefer 'featured' refs,")
    lines.append("  // and return the top 4 across different brands (so the home carousel has visual variety).")
    lines.append('  const available = watches.filter(w => w.status === \'Available\');')
    lines.append('  const byBrand = new Map<string, Watch>();')
    lines.append('  for (const w of [...available].sort((a, b) => {')
    lines.append('    const fa = a.featured ? 1 : 0;')
    lines.append('    const fb = b.featured ? 1 : 0;')
    lines.append('    if (fa !== fb) return fb - fa;')
    lines.append('    return b.priceUsd - a.priceUsd;')
    lines.append('  })) {')
    lines.append('    if (!byBrand.has(w.brand)) byBrand.set(w.brand, w);')
    lines.append('  }')
    lines.append('  return Array.from(byBrand.values()).slice(0, 4);')
    lines.append('}')
    lines.append('')
    lines.append('export function getWatchBySlug(slug: string): Watch | undefined {')
    lines.append('  return watches.find(w => w.slug === slug);')
    lines.append('}')
    lines.append('')
    lines.append('export function getRelatedWatches(watch: Watch, count = 3): Watch[] {')
    lines.append('  return watches')
    lines.append("    .filter(w => w.id !== watch.id && w.status === 'Available' && (w.brand === watch.brand || w.category === watch.category))")
    lines.append('    .slice(0, count);')
    lines.append('}')
    lines.append('')
    lines.append('export function formatPrice(usd: number): string {')
    lines.append("  return `$${usd.toLocaleString('en-US')} USD`;")
    lines.append('}')
    lines.append('')
    return '\n'.join(lines)


def main():
    csv_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_CSV
    print(f'Reading {csv_path}')
    existing = load_existing_images(OUTPUT_PATH)
    existing_brands = load_existing_brands(OUTPUT_PATH)
    print(f'Loaded {len(existing)} existing slug->image mappings')
    status_overrides = load_status_overrides()
    if status_overrides:
        print(f'Status overrides: {len(status_overrides)}')
        for slug, st in status_overrides.items():
            print(f'  {slug} -> {st}')

    existing_by_ref = load_existing_by_ref(OUTPUT_PATH)
    print(f'Indexed {len(existing_by_ref)} existing brand+reference keys')

    corrections = load_corrections()
    if corrections:
        print(f'Loaded {len(corrections)} catalog corrections')

    watches, needs_photo, renamed, corrected = build_watches(
        csv_path, existing, status_overrides, existing_by_ref, corrections
    )
    print(f'Built {len(watches)} watches')

    new_slugs = {w["slug"] for w in watches}
    removed = set(existing) - new_slugs
    added = new_slugs - set(existing)
    print(f'Added: {len(added)} | Removed: {len(removed)} | Unchanged: {len(new_slugs & set(existing))}')
    if added:
        print('  + ' + '\n  + '.join(sorted(added)))
    if removed:
        print('  - ' + '\n  - '.join(sorted(removed)))

    from collections import Counter
    by_brand = Counter(w['brand'] for w in watches)
    print('Top brands:', sorted(by_brand.items(), key=lambda x: -x[1])[:8])

    ts = emit_ts(watches)
    OUTPUT_PATH.write_text(ts, encoding='utf-8')
    print(f'Wrote {OUTPUT_PATH}')

    # JSON sidecar consumed by scripts/admin-server.mjs (the local admin GUI)
    json_path = OUTPUT_PATH.with_suffix('.json')
    json_path.write_text(json.dumps(watches, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Wrote {json_path}')

    # Maintain product-slug redirects so removed catalog entries don't
    # become 404s in Google Search Console. See public/_redirects.
    available_brand_slugs = {
        brand_landing_slug(w['brand'])
        for w in watches
        if w.get('status', 'Available') == 'Available'
    }
    # Only treat it as a rename if the new slug actually got published — a
    # renamed watch that was held back for want of a photo has no page to
    # point at, so its old URL falls through to the brand landing instead.
    published = {w['slug'] for w in watches}
    renamed_slugs = {
        r['was_slug']: r['now_slug']
        for r in renamed
        if r['now_slug'] in published and r['was_slug'] != r['now_slug']
    }
    sync_product_redirects(removed, added, existing_brands, REDIRECTS_PATH,
                           available_brand_slugs, renamed_slugs)

    # Mirror those tombstones into next.config.mjs (the static _redirects file
    # is shadowed by next-on-pages' _routes.json on Cloudflare).
    sync_next_config_redirects(REDIRECTS_PATH, NEXT_CONFIG_PATH)

    # Machine-readable record of everything this run did NOT publish, plus the
    # judgement calls it made. Consumed by the admin review screen; until that
    # exists it is the answer to "what did the import quietly drop?".
    report = {
        '_doc': ('Written by scripts/import-catalog-csv.py on each run. '
                 'needs_photo: in the catalog but excluded from the site for want '
                 'of a photo. renamed: same brand+reference as an existing watch '
                 'but a different model name — the photo was carried over, but '
                 'confirm the rename is real and not two different watches '
                 'sharing a reference.'),
        'source_csv': str(csv_path),
        'built': len(watches),
        'needs_photo': sorted(needs_photo, key=lambda r: -r['priceUsd']),
        'needs_photo_value_usd': sum(r['priceUsd'] for r in needs_photo),
        'renamed': renamed,
        'corrected': corrected,
    }
    IMPORT_REPORT_PATH.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + '\n', encoding='utf-8'
    )
    print(f'Wrote {IMPORT_REPORT_PATH}')


if __name__ == '__main__':
    main()
