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
import struct
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CATALOG_SOURCE_PATH = REPO / 'scripts' / '_catalog-source.json'
OUTPUT_PATH = REPO / 'src' / 'data' / 'watches.ts'
CATALOG_PHOTO_DIR = REPO / 'public' / 'images' / 'watches' / 'catalog'
STATUS_OVERRIDES_PATH = REPO / 'scripts' / '_status-overrides.json'
# How the site spells each brand, edited in the admin (Relojes > Nombres de marcas) and exported from D1 by the publish job
# (scripts/export-brand-names-from-d1.mjs). Absent = the built-in BRAND_DISPLAY below.
BRAND_NAMES_PATH = REPO / 'scripts' / '_brand-names.json'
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
# This is only the DEFAULT: the admin's list (Relojes > Nombres de marcas, exported to scripts/_brand-names.json) decides once it exists.
EXCLUDED_BRANDS = {
    'BULOVA',
    'CITIZEN',
    'EDOX',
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
    'CHOPARD': 'Chopard',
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
    'RAYMOND WEIL': 'Raymond Weil',
    'ROLEX': 'Rolex',
    'SEIKO': 'Seiko',
    'TAG HEUER': 'TAG Heuer',
    'TISSOT': 'Tissot',
    'TUDOR': 'Tudor',
    'VICTORINOX': 'Victorinox',
}


def brand_key(raw: str) -> str:
    """The key a brand is looked up by: spaces collapsed, UPPER CASE. Mirrors brandKey() in admin/src/lib/brands.js."""
    return ' '.join(raw.split()).upper()


def load_brand_names():
    """(names, excluded) from the admin's list when the publish job exported it, else the built-in map and EXCLUDED_BRANDS.

    The file is { KEY: { "display": "Spelling", "enabled": true|false } } (an older file of plain { KEY: "Spelling" } still reads, all enabled).
    A brand that is in neither the list nor the built-in map imports in title case, and is sold: only `enabled: false` keeps a brand off the site."""
    if not BRAND_NAMES_PATH.exists():
        return dict(BRAND_DISPLAY), set(EXCLUDED_BRANDS)
    data = json.loads(BRAND_NAMES_PATH.read_text(encoding='utf-8'))
    names, excluded = {}, set()
    for k, v in data.items():
        if not isinstance(k, str):
            continue
        display, enabled = (v, True) if isinstance(v, str) else ((v.get('display'), v.get('enabled', True)) if isinstance(v, dict) else (None, True))
        key = brand_key(k)
        if isinstance(display, str) and display.strip():
            names[key] = display.strip()
        if enabled is False or enabled == 0:
            excluded.add(key)
    return names, excluded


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


def image_size(path: Path):
    """(width, height) of a PNG or JPEG, or None.

    Read from the file header rather than guessed: the catalog photos are
    bbox-trimmed per piece, so they have 62 distinct sizes across 77 files and
    no single constant would be true. Schema.org ImageObject carries these, and
    a wrong number there is worse than a missing one. No Pillow dependency —
    the importer has to run in CI with nothing but stdlib.
    """
    try:
        data = path.read_bytes()
    except OSError:
        return None

    if data[:8] == b'\x89PNG\r\n\x1a\n':
        width, height = struct.unpack('>II', data[16:24])
        return int(width), int(height)

    if data[:2] == b'\xff\xd8':  # JPEG: walk the segments to the frame header
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker in (0xD8, 0xD9, 0x01) or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB):
                height, width = struct.unpack('>HH', data[i + 5:i + 9])
                return int(width), int(height)
            i += 2 + struct.unpack('>H', data[i + 2:i + 4])[0]
    return None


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


def sync_product_redirects(removed_slugs: set, added_slugs: set, old_brands: dict, redirects_path: Path, available_brand_slugs: set):
    """Maintain the managed block in public/_redirects.

    - For each removed slug: add `/product/<slug> /watches/<brand-kebab> 301`
      if not already present (target brand derived from old watches.ts).
    - For each added slug (slug came back): drop its entry from the block.
    - Anything else inside the block is preserved as-is (tombstones for slugs
      removed before this mechanism existed, like rolex-datejust-16000).
    """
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


def build_watches(csv_path: Path, existing_images: dict, status_overrides: dict):
    watches = []
    used_slugs = set()
    skipped_no_model = 0
    skipped_price_range = 0
    skipped_excluded_brand = 0
    brand_names, excluded_brands = load_brand_names()
    skipped_no_photo = 0

    with csv_path.open('r', encoding='utf-8', newline='') as f:
        reader = csv.reader(f)
        rows = list(reader)

    if not rows:
        return watches

    # Header row 0: Marca, Referencia, Modelo, Size (MM), Movement, Caja, Papeles, Precio
    # Optional 9th/10th columns (written by scripts/export-d1-to-csv.py): Id and
    # Slug. When present they win, because D1 assigns ids and slugs once and never
    # reuses them; the legacy 8-column CSV still gets positional ids and
    # collision-suffixed slugs exactly as before.
    for row in rows[1:]:
        if len(row) < 8:
            continue
        raw_brand = (row[0] or '').strip()
        if not raw_brand:
            continue
        if brand_key(raw_brand) in excluded_brands:
            skipped_excluded_brand += 1
            continue
        reference = (row[1] or '').strip()
        model = (row[2] or '').strip()
        if not model:
            skipped_no_model += 1
            continue

        price = parse_price(row[7])
        if price < 50:  # no ceiling: only a price under $50 (almost always a typo) is dropped
            skipped_price_range += 1
            continue

        brand = brand_names.get(brand_key(raw_brand), ' '.join(raw_brand.split()).title())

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
        fixed_slug = (row[9] or '').strip() if len(row) > 9 else ''
        if fixed_slug:
            slug = fixed_slug
            if slug in used_slugs:
                raise SystemExit(f'Duplicate Slug in CSV: {slug}')
        else:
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

        fixed_id = (row[8] or '').strip() if len(row) > 8 else ''
        # Column 11 (Vendido): the Panama day a piece was marked Sold, YYYY-MM-DD; only read for Sold pieces.
        sold_raw = (row[10] or '').strip() if len(row) > 10 else ''
        sold_at = sold_raw if re.fullmatch(r'\d{4}-\d{2}-\d{2}', sold_raw) else ''
        if fixed_id:
            watch_id = fixed_id
        else:
            idx = len(watches) + 1
            watch_id = f'pt-{idx:03d}'

        # Photo selection priority:
        #   1. /public/images/watches/catalog/<slug>.png (or .jpg) exists on disk (real photo)
        #   2. existing watches.ts entry pointed at something else that ALSO still
        #      exists on disk (e.g. a JPG variant or external URL)
        #   3. brand placeholder SVG
        # Critical: never trust a watches.ts path that has been deleted from disk —
        # that's the bug that lets bad photos linger after manual cleanup.
        public_dir = REPO / 'public'
        # A photo uploaded from the admin may be a JPG (scripts/fetch-watch-photos-from-d1.mjs puts it here); PNG wins if both exist.
        catalog_photo = next((ext for ext in ('png', 'jpg') if (CATALOG_PHOTO_DIR / f'{slug}.{ext}').exists()), None)
        if catalog_photo:
            images = [f'/images/watches/catalog/{slug}.{catalog_photo}']
            # The other photos uploaded from the admin follow the cover, in this order: back, side view, detail (each optional; the front stays the cover).
            for part in ('back', 'side', 'detail'):
                extra = next((ext for ext in ('png', 'jpg') if (CATALOG_PHOTO_DIR / f'{slug}.{part}.{ext}').exists()), None)
                if extra:
                    images.append(f'/images/watches/catalog/{slug}.{part}.{extra}')
        else:
            inherited = existing_images.get(slug, [])
            valid_inherited = []
            for img in inherited:
                if img.startswith('http://') or img.startswith('https://'):
                    valid_inherited.append(img)  # external URL; trust it
                else:
                    on_disk = public_dir / img.lstrip('/')
                    if on_disk.exists():
                        valid_inherited.append(img)
            if valid_inherited:
                images = valid_inherited
            else:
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
            skipped_no_photo += 1
            used_slugs.discard(slug)  # free the slug since the entry won't be added
            continue
        else:
            status = 'Available'

        if status != 'Available':
            featured = False

        sold_extra = {'soldAt': sold_at} if (status == 'Sold' and sold_at) else {}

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
            # Measured, not assumed; omitted for SVG placeholders, which have no
            # intrinsic pixel size.
            'imageSizes': [
                list(size)
                for size in (image_size(REPO / 'public' / img.lstrip('/')) for img in images)
                if size
            ],
            'status': status,
            'featured': featured,
            **sold_extra,
        })

    print(f'Skipped (no model): {skipped_no_model}')
    print(f'Skipped (price out of range): {skipped_price_range}')
    print(f'Skipped (excluded brand): {skipped_excluded_brand}')
    print(f'Skipped (no real photo): {skipped_no_photo}')
    return watches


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
    lines.append('  /** [width, height] per entry in `images`, measured from the file. */')
    lines.append('  imageSizes?: [number, number][];')
    lines.append("  category?: 'Sport' | 'Dress' | 'Vintage' | 'Complication';")
    lines.append("  status: 'Available' | 'Sold' | 'Reserved';")
    lines.append('  /** Panama day the piece was marked Sold (YYYY-MM-DD); only on Sold pieces. */')
    lines.append('  soldAt?: string;')
    lines.append('  featured?: boolean;')
    lines.append('}')
    lines.append('')
    lines.append('export const watches: Watch[] = [')

    key_order = [
        'id', 'slug', 'brand', 'model', 'reference', 'movement', 'caseSizeMm',
        'priceUsd', 'hasBox', 'hasPapers', 'images', 'imageSizes', 'status', 'soldAt', 'featured',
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
    lines.append('  // Most pieces carry no category, so an unguarded')
    lines.append('  // `w.category === watch.category` matched undefined to undefined and')
    lines.append('  // made every watch "related" to every other — a Rolex page recommending')
    lines.append("  // whatever sorted first. Same brand wins, then same category when both")
    lines.append('  // actually have one, then the closest price.')
    lines.append("  const pool = watches.filter(w => w.id !== watch.id && w.status === 'Available');")
    lines.append('  const sameBrand = pool.filter(w => w.brand === watch.brand);')
    lines.append('  const sameCategory = watch.category')
    lines.append('    ? pool.filter(w => w.category === watch.category && w.brand !== watch.brand)')
    lines.append('    : [];')
    lines.append('  const byPrice = [...pool].sort(')
    lines.append('    (a, b) => Math.abs(a.priceUsd - watch.priceUsd) - Math.abs(b.priceUsd - watch.priceUsd)')
    lines.append('  );')
    lines.append('  const seen = new Set<string>();')
    lines.append('  const out: Watch[] = [];')
    lines.append('  for (const candidate of [...sameBrand, ...sameCategory, ...byPrice]) {')
    lines.append('    if (out.length >= count) break;')
    lines.append('    if (seen.has(candidate.id)) continue;')
    lines.append('    seen.add(candidate.id);')
    lines.append('    out.push(candidate);')
    lines.append('  }')
    lines.append('  return out;')
    lines.append('}')
    lines.append('')
    lines.append('export function formatPrice(usd: number): string {')
    lines.append("  return `$${usd.toLocaleString('en-US')} USD`;")
    lines.append('}')
    lines.append('')
    return '\n'.join(lines)


def default_csv() -> Path:
    """The catalog CSV declared in scripts/_catalog-source.json.

    Kept in one file because watches.ts, the local edit tool and the hosted
    admin must all point at the same CSV: when they drifted apart, rerunning
    the importer silently dropped every listing whose photo slug the stale CSV
    could no longer produce.
    """
    if not CATALOG_SOURCE_PATH.exists():
        sys.exit(f'ERROR: {CATALOG_SOURCE_PATH} missing — it declares which CSV the catalog is built from')
    csv_rel = json.loads(CATALOG_SOURCE_PATH.read_text(encoding='utf-8')).get('csv')
    if not csv_rel:
        sys.exit(f'ERROR: {CATALOG_SOURCE_PATH} has no "csv" key')
    return REPO / csv_rel


def main():
    csv_path = Path(sys.argv[1]) if len(sys.argv) > 1 else default_csv()
    print(f'Reading {csv_path}')
    existing = load_existing_images(OUTPUT_PATH)
    existing_brands = load_existing_brands(OUTPUT_PATH)
    print(f'Loaded {len(existing)} existing slug->image mappings')
    status_overrides = load_status_overrides()
    if status_overrides:
        print(f'Status overrides: {len(status_overrides)}')
        for slug, st in status_overrides.items():
            print(f'  {slug} -> {st}')

    watches = build_watches(csv_path, existing, status_overrides)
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
    sync_product_redirects(removed, added, existing_brands, REDIRECTS_PATH, available_brand_slugs)

    # Mirror those tombstones into next.config.mjs (the static _redirects file
    # is shadowed by next-on-pages' _routes.json on Cloudflare).
    sync_next_config_redirects(REDIRECTS_PATH, NEXT_CONFIG_PATH)


if __name__ == '__main__':
    main()
