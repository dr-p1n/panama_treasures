#!/usr/bin/env python3
"""
Rotate a staged catalog photo in place, preserving transparency + the bbox-trim
padding. Used by the admin tool's rotate buttons.

  python3 scripts/rotate-staged.py --slug <slug> --direction left|right|flip

`left`  = 90° counter-clockwise
`right` = 90° clockwise
`flip`  = 180°

Exit 0 success, non-zero on error.
"""
import argparse
import re
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError as e:
    print(f"missing Pillow: {e}", file=sys.stderr)
    sys.exit(2)

SLUG_RE = re.compile(r'^[a-z0-9][a-z0-9-]*$')

REPO = Path(__file__).resolve().parent.parent
STAGING_DIR = REPO / 'public' / 'images' / 'watches' / 'catalog' / '_staging'

DIRECTIONS = {
    'left': Image.ROTATE_90,
    'right': Image.ROTATE_270,
    'flip': Image.ROTATE_180,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slug', required=True)
    ap.add_argument('--direction', required=True, choices=list(DIRECTIONS))
    args = ap.parse_args()

    if not SLUG_RE.match(args.slug) or len(args.slug) > 120:
        print(f"invalid slug: {args.slug!r}", file=sys.stderr)
        sys.exit(1)

    target = STAGING_DIR / f'{args.slug}.png'
    # Defense-in-depth: resolved path must be inside staging dir
    resolved = target.resolve()
    staging_resolved = STAGING_DIR.resolve()
    try:
        resolved.relative_to(staging_resolved)
    except ValueError:
        print('path traversal blocked', file=sys.stderr)
        sys.exit(1)

    if not target.exists():
        print(f"staged file not found: {target.name}", file=sys.stderr)
        sys.exit(1)

    img = Image.open(target).convert('RGBA')
    rotated = img.transpose(DIRECTIONS[args.direction])
    rotated.save(target, 'PNG', optimize=True)
    print(f"rotated {target.name} {args.direction} → {rotated.size}", file=sys.stderr)


if __name__ == '__main__':
    main()
