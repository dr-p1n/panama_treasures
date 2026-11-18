#!/usr/bin/env python3
"""
Extract watches from a Canva marketing PDF and cross-reference against a CSV batch.

Usage:
    python3 scripts/extract-pdf-photos.py \\
        --pdf "catalogo mayo/mayo 24/CATALOGO MAYO PANAMA TREASURES 24.5.2026.pdf" \\
        --csv "catalogo mayo/mayo 24/CATALOGO RELOJES 24.5.2026" \\
        --report /tmp/pdf-xref-report.json

PIECE B (this version): text extraction + CSV match. No photos yet.
Output JSON layout:
    {
        "pdf_path", "csv_path", "extracted_at", "total_pages",
        "matches": [{page, position, canva: {...}, csv: {...}, slug, discrepancies: [...]}],
        "unmatched_pdf": [{page, canva: {...}}],
        "unmatched_csv": [{...csv_row}]
    }

PIECE C (next version) will add photo extraction via pdfimages and append
`stagedPng: <relative path>` to each match.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PROCESS_PHOTO = REPO / 'scripts' / 'process-photo.py'
# Image-extraction tuning. Watch photos are square-ish ~500-1500 px; Canva
# template chrome is wider (banners ~2800x1872, aspect 0.67) and brand logos
# are smaller (216-308 px). The window below targets the actual watch images.
MIN_IMAGE_PIXELS = 400 * 400
MIN_ASPECT_RATIO = 0.75  # height/width — reject 0.67 banner aspect
MAX_ASPECT_RATIO = 1.4   # tall watches OK, reject extreme portraits

# REF: anchor — captures from `REF:` to end of line OR a 4+ space column gap.
# Refs may contain dots, dashes, slashes, and single spaces (e.g. "CH 35 S").
# Refs that span multiple visual lines (e.g. Omega's "231.10.39.61.02.001")
# get caught only partially here — prefix-fallback matching in load_csv_rows
# handles the rest.
REF_PATTERN = re.compile(r'REF:[ \t]*([A-Z0-9][A-Z0-9.\-/ ]*?)[ \t]*(?:\s{4,}|\s*$)', re.IGNORECASE | re.MULTILINE)
# Words that look like refs but aren't — these slip in when the ref slot is empty.
REF_BLOCKLIST = {'quartz', 'automatic', 'automático', 'mechanic', 'mecánico', 'manual', ''}
SIZE_PATTERN = re.compile(r'(\d{1,2}(?:\.\d)?)\s*mm\b', re.IGNORECASE)
PRICE_PATTERN = re.compile(r'PRECIO[.\s]*\$\s*([\d,]+)', re.IGNORECASE)
MOVEMENT_PATTERN = re.compile(r'\b(Automático|Automatic|Quartz|Mechanic|Mecánico)\b', re.IGNORECASE)

MOVEMENT_NORMALIZE = {
    'automático': 'Automatic',
    'automatic': 'Automatic',
    'quartz': 'Quartz',
    'mechanic': 'Mechanic',
    'mecánico': 'Mechanic',
}


def norm_ref(s: str) -> str:
    """Lowercase + strip non-alphanumerics. Matches the importer's behavior."""
    if not s:
        return ''
    return re.sub(r'[^A-Z0-9]', '', s.upper())


def kebab(s: str) -> str:
    s = s.lower()
    s = re.sub(r'[^a-z0-9]+', '-', s)
    return s.strip('-')


def parse_price(s: str | None) -> int | None:
    if not s:
        return None
    cleaned = s.strip().strip('"').replace('$', '').replace(',', '').strip()
    try:
        return int(float(cleaned))
    except (ValueError, TypeError):
        return None


def run_pdftotext(pdf_path: Path) -> list[str]:
    """Run pdftotext with -layout, return text per page (split on \\f form feed)."""
    result = subprocess.run(
        ['pdftotext', '-layout', str(pdf_path), '-'],
        capture_output=True, text=True, check=True,
    )
    # pdftotext separates pages with \f (form feed)
    pages = result.stdout.split('\f')
    return pages


def extract_pdf_image_metadata(pdf_path: Path) -> list[dict]:
    """Parse `pdfimages -list` output → list of image dicts with page + dimensions.

    Skips mask layers (`smask`) and tiny decorative images. Returns sorted-by-num.
    """
    result = subprocess.run(
        ['pdfimages', '-list', str(pdf_path)],
        capture_output=True, text=True, check=True,
    )
    images = []
    for line in result.stdout.splitlines():
        parts = line.split()
        if len(parts) < 14:
            continue
        # Columns: page num type width height color comp bpc enc interp object ID x-ppi y-ppi size ratio
        try:
            page = int(parts[0])
            num = int(parts[1])
            kind = parts[2]
            width = int(parts[3])
            height = int(parts[4])
        except (ValueError, IndexError):
            continue
        # Skip alpha masks — they pair with the previous image entry
        if kind == 'smask':
            continue
        if width * height < MIN_IMAGE_PIXELS:
            continue
        # Aspect ratio filter — watch photos are roughly square; reject template banners
        ratio = height / width if width else 0
        if ratio < MIN_ASPECT_RATIO or ratio > MAX_ASPECT_RATIO:
            continue
        images.append({
            'page': page, 'num': num, 'kind': kind,
            'width': width, 'height': height,
            'pixels': width * height,
            'aspect': round(ratio, 2),
        })
    return images


def dump_pdf_images(pdf_path: Path, out_dir: Path) -> dict[int, Path]:
    """Run `pdfimages -all`, return {image_num: file_path}."""
    out_dir.mkdir(parents=True, exist_ok=True)
    # Clear any prior dump so we don't pick up stale files
    for f in out_dir.glob('img-*'):
        f.unlink()
    subprocess.run(
        ['pdfimages', '-all', str(pdf_path), str(out_dir / 'img')],
        check=True,
    )
    files = {}
    for f in sorted(out_dir.iterdir()):
        m = re.match(r'img-(\d+)\.[a-z]+$', f.name)
        if m:
            files[int(m.group(1))] = f
    return files


def run_pipeline(src: Path, dst: Path) -> tuple[bool, str]:
    """Shell out to process-photo.py. Returns (ok, log)."""
    try:
        result = subprocess.run(
            ['python3', str(PROCESS_PHOTO), '--input', str(src), '--output', str(dst)],
            capture_output=True, text=True, check=True, cwd=str(REPO),
        )
        return True, result.stderr
    except subprocess.CalledProcessError as e:
        return False, (e.stderr or '') + '\n' + (e.stdout or '')


def extract_watches_from_page(page_text: str, page_num: int) -> list[dict]:
    """
    Parse a single PDF page; return one entry per REF: occurrence.

    The Canva template puts 1-2 watches per page. Each watch's structure (approx):
        <MODEL line(s)>
        <SIZE> mm        REF: <ref>
        <MOVEMENT>
        ...
        PRECIO...... $<price>

    Strategy: anchor on REF: matches. For each REF at position P, the watch's
    metadata lives in the window from `previous REF (or page start)` to
    `next REF (or page end)`.
    """
    watches = []
    # Collect REF matches, dropping ones that resolve to non-ref tokens (movement
    # keywords slip in when the Canva template's REF slot is empty).
    refs = []
    for m in REF_PATTERN.finditer(page_text):
        candidate = m.group(1).strip().rstrip('.,').strip()
        if candidate.lower() in REF_BLOCKLIST:
            continue
        if len(candidate) < 2:
            continue
        refs.append((m.start(), m.end(), candidate))
    if not refs:
        return watches

    # Build window boundaries: each ref gets the text from prev-ref-end (or 0)
    # to next-ref-start (or end-of-page).
    for i, (start, end, ref_value) in enumerate(refs):
        # Window: from end of previous match (or page start) to start of next match (or end of page)
        win_start = refs[i - 1][1] if i > 0 else 0
        win_end = refs[i + 1][0] if i + 1 < len(refs) else len(page_text)
        window = page_text[win_start:win_end]
        # The model name(s) live before the size line. We pull lines from the window
        # that are not size/movement/price/refs themselves. First content line wins.
        size_m = SIZE_PATTERN.search(window)
        movement_m = MOVEMENT_PATTERN.search(window)
        price_m = PRICE_PATTERN.search(window)
        # Extract model: take non-empty lines from the window, skip the ones
        # containing the size/movement/REF/price patterns. First remaining line
        # is the model name.
        model = None
        for raw_line in window.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            if REF_PATTERN.search(line):
                continue
            if SIZE_PATTERN.search(line) and 'mm' in line.lower():
                continue
            if MOVEMENT_PATTERN.search(line) and len(line.split()) <= 3:
                continue
            if PRICE_PATTERN.search(line):
                continue
            model = line
            break
        watches.append({
            'page': page_num,
            'position': 'top' if i == 0 else ('bottom' if i == len(refs) - 1 else f'middle-{i}'),
            'canva': {
                'ref': ref_value,
                'model': model,
                'size': size_m.group(1) if size_m else None,
                'movement': MOVEMENT_NORMALIZE.get(movement_m.group(1).lower(), movement_m.group(1)) if movement_m else None,
                'price': parse_price(price_m.group(1)) if price_m else None,
            },
        })
    return watches


def load_csv_rows(csv_path: Path) -> dict[str, dict]:
    """Return {normalized_ref: row_dict}."""
    rows = {}
    with csv_path.open(newline='', encoding='utf-8') as f:
        reader = csv.reader(f)
        try:
            header = next(reader)
        except StopIteration:
            return rows
        for i, row in enumerate(reader, start=2):
            if len(row) < 8:
                continue
            ref_raw = row[1].strip() if len(row) > 1 else ''
            if not ref_raw:
                continue
            nr = norm_ref(ref_raw)
            rows[nr] = {
                'line': i,
                'brand': row[0].strip(),
                'reference': ref_raw,
                'model': row[2].strip(),
                'size': row[3].strip(),
                'movement': row[4].strip(),
                'caja': row[5].strip(),
                'papeles': row[6].strip(),
                'price': parse_price(row[7]),
            }
    return rows


def compute_discrepancies(canva: dict, csv_row: dict) -> list[dict]:
    """Compare extracted-from-PDF fields to CSV row. Skip brand (PDF rarely shows it cleanly)."""
    out = []
    # Size: PDF may show "38.5" while CSV shows "38.5" — string compare after normalize
    if canva.get('size') and csv_row.get('size'):
        if str(canva['size']).strip() != str(csv_row['size']).strip():
            out.append({'field': 'size', 'canva': canva['size'], 'csv': csv_row['size']})
    if canva.get('movement') and csv_row.get('movement'):
        if canva['movement'].lower() != csv_row['movement'].lower():
            out.append({'field': 'movement', 'canva': canva['movement'], 'csv': csv_row['movement']})
    if canva.get('price') is not None and csv_row.get('price') is not None:
        if canva['price'] != csv_row['price']:
            out.append({'field': 'price', 'canva': canva['price'], 'csv': csv_row['price']})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pdf', required=True)
    ap.add_argument('--csv', required=True)
    ap.add_argument('--report', required=True, help='Output path for JSON report')
    ap.add_argument('--out-staging', default=str(REPO / 'public/images/watches/catalog/_staging'),
                    help='Directory to drop processed transparent PNGs (default: catalog/_staging)')
    ap.add_argument('--skip-photos', action='store_true',
                    help='Cross-reference only; do not extract photos (Piece B mode)')
    args = ap.parse_args()

    pdf_path = Path(args.pdf)
    csv_path = Path(args.csv)
    report_path = Path(args.report)

    if not pdf_path.exists():
        print(f'PDF not found: {pdf_path}', file=sys.stderr)
        sys.exit(1)
    if not csv_path.exists():
        print(f'CSV not found: {csv_path}', file=sys.stderr)
        sys.exit(1)

    print(f'reading {pdf_path}', file=sys.stderr)
    pages = run_pdftotext(pdf_path)
    print(f'  {len(pages)} pages', file=sys.stderr)

    print(f'reading {csv_path}', file=sys.stderr)
    csv_rows = load_csv_rows(csv_path)
    print(f'  {len(csv_rows)} CSV rows with REF', file=sys.stderr)

    # Walk pages, extract watches
    all_canva = []
    for i, page in enumerate(pages, start=1):
        watches = extract_watches_from_page(page, i)
        for w in watches:
            all_canva.append(w)
    print(f'  found {len(all_canva)} watches in PDF', file=sys.stderr)

    # Match against CSV. First try exact normalized ref; on miss, fall back to
    # prefix matching (handles refs that pdftotext split across visual lines —
    # e.g. PDF "231.10.39" vs CSV "231.10.39.61.02.001").
    matches = []
    unmatched_pdf = []
    matched_refs = set()
    csv_keys_sorted = sorted(csv_rows.keys(), key=len, reverse=True)
    for w in all_canva:
        nr = norm_ref(w['canva']['ref'])
        csv_row = csv_rows.get(nr)
        match_kind = 'exact'
        if not csv_row and len(nr) >= 4:
            # Look for CSV refs that start with our candidate. Unique prefix wins.
            candidates = [k for k in csv_keys_sorted if k.startswith(nr) and k != nr]
            if len(candidates) == 1:
                csv_row = csv_rows[candidates[0]]
                nr = candidates[0]
                match_kind = 'prefix'
            elif len(candidates) > 1:
                # Ambiguous — flag but don't match
                w['canva']['ambiguous_prefix_matches'] = candidates
        if csv_row:
            slug = kebab(f"{csv_row['brand']} {csv_row['model']} {csv_row['reference']}")
            matches.append({
                **w,
                'csv': csv_row,
                'slug': slug,
                'match_kind': match_kind,
                'discrepancies': compute_discrepancies(w['canva'], csv_row),
            })
            matched_refs.add(nr)
        else:
            unmatched_pdf.append(w)

    unmatched_csv = [row for nr, row in csv_rows.items() if nr not in matched_refs]

    # ---- Photo extraction (Piece C) ----
    photo_results = {'staged': 0, 'failed': 0, 'no_image': 0}
    if not args.skip_photos:
        print('extracting embedded PDF images...', file=sys.stderr)
        img_dir = Path('/tmp/pdf-extract')
        files = dump_pdf_images(pdf_path, img_dir)
        print(f'  dumped {len(files)} images to {img_dir}', file=sys.stderr)
        meta = extract_pdf_image_metadata(pdf_path)
        # Group images per page, sorted by pixel count descending (largest first)
        by_page: dict[int, list[dict]] = {}
        for m_img in meta:
            by_page.setdefault(m_img['page'], []).append(m_img)
        for page_imgs in by_page.values():
            page_imgs.sort(key=lambda x: -x['pixels'])

        # Group matches per page in document order (top of page first)
        matches_by_page: dict[int, list[dict]] = {}
        for m in matches:
            matches_by_page.setdefault(m['page'], []).append(m)

        staging = Path(args.out_staging)
        staging.mkdir(parents=True, exist_ok=True)

        for page, page_matches in matches_by_page.items():
            available = by_page.get(page, [])
            # Take the top-N largest images on this page where N = number of watches
            # found via REF anchors. If fewer images than watches, some get no photo.
            n = len(page_matches)
            chosen = available[:n]
            for m, img_meta in zip(page_matches, chosen):
                src = files.get(img_meta['num'])
                if not src:
                    photo_results['no_image'] += 1
                    m['staged_png'] = None
                    m['staged_reason'] = 'image file missing from dump'
                    continue
                dst = staging / f"{m['slug']}.png"
                print(f"  page {page} → {m['slug']} (image #{img_meta['num']}, {img_meta['width']}x{img_meta['height']})", file=sys.stderr)
                ok, log = run_pipeline(src, dst)
                if ok:
                    m['staged_png'] = f'_staging/{m["slug"]}.png'
                    photo_results['staged'] += 1
                else:
                    m['staged_png'] = None
                    m['staged_reason'] = log[:300]
                    photo_results['failed'] += 1
            # Watches without an image (page had fewer images than refs)
            for m in page_matches[len(chosen):]:
                m['staged_png'] = None
                m['staged_reason'] = 'page had fewer images than refs'
                photo_results['no_image'] += 1

    report = {
        'pdf_path': str(pdf_path),
        'csv_path': str(csv_path),
        'extracted_at': datetime.now(timezone.utc).isoformat(),
        'total_pages': len(pages),
        'watches_found_in_pdf': len(all_canva),
        'csv_rows': len(csv_rows),
        'matches': matches,
        'unmatched_pdf': unmatched_pdf,
        'unmatched_csv': unmatched_csv,
        'discrepancy_count': sum(1 for m in matches if m['discrepancies']),
        'photo_results': photo_results,
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False, default=str), encoding='utf-8')
    print('', file=sys.stderr)
    print(f'matches:        {len(matches)}', file=sys.stderr)
    print(f'unmatched_pdf:  {len(unmatched_pdf)} (in PDF, not in CSV)', file=sys.stderr)
    print(f'unmatched_csv:  {len(unmatched_csv)} (in CSV, not in PDF)', file=sys.stderr)
    print(f'discrepancies:  {report["discrepancy_count"]} (matched but field mismatch)', file=sys.stderr)
    if not args.skip_photos:
        print(f'photos staged:  {photo_results["staged"]}', file=sys.stderr)
        print(f'photos failed:  {photo_results["failed"]}', file=sys.stderr)
        print(f'photos missing: {photo_results["no_image"]}', file=sys.stderr)
    print(f'wrote report:   {report_path}', file=sys.stderr)


if __name__ == '__main__':
    main()
