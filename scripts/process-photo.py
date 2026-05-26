#!/usr/bin/env python3
"""
Transparent-PNG pipeline for catalog photos.

  python3 scripts/process-photo.py --input <src> --output <dst.png>

Runs: rembg background removal -> alpha-threshold sharpen (low=80, high=180)
-> bbox trim with 15px transparent padding -> save as PNG.

Input can be any format Pillow reads (JPG, PNG, HEIC via pillow-heif if installed).
Output is always a 4-channel RGBA PNG with alpha=0 around the watch.

Exit codes: 0 success, non-zero on error (stderr explains).
"""
import argparse
import io
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
    from rembg import remove
except ImportError as e:
    print(f"missing dependency: {e}. Install with: pip install --user rembg onnxruntime pillow", file=sys.stderr)
    sys.exit(2)


def sharpen_alpha(img: Image.Image, low: int = 80, high: int = 180) -> Image.Image:
    """Make the alpha mask less fuzzy: alpha < low -> 0, alpha > high -> 255, in-between scaled."""
    if img.mode != 'RGBA':
        img = img.convert('RGBA')
    r, g, b, a = img.split()
    pixels = a.load()
    w, h = a.size
    span = max(1, high - low)
    for y in range(h):
        for x in range(w):
            v = pixels[x, y]
            if v <= low:
                pixels[x, y] = 0
            elif v >= high:
                pixels[x, y] = 255
            else:
                pixels[x, y] = int((v - low) * 255 / span)
    return Image.merge('RGBA', (r, g, b, a))


def bbox_trim(img: Image.Image, padding: int = 15) -> Image.Image:
    """Crop to the non-transparent bounding box with N px transparent padding around it."""
    if img.mode != 'RGBA':
        img = img.convert('RGBA')
    bbox = img.split()[3].getbbox()
    if bbox is None:
        return img  # fully transparent, leave alone
    left, upper, right, lower = bbox
    w, h = img.size
    left = max(0, left - padding)
    upper = max(0, upper - padding)
    right = min(w, right + padding)
    lower = min(h, lower + padding)
    cropped = img.crop((left, upper, right, lower))
    # Re-pad to ensure exact `padding` px transparent margin on all sides
    new_w = cropped.width
    new_h = cropped.height
    canvas = Image.new('RGBA', (new_w, new_h), (0, 0, 0, 0))
    canvas.paste(cropped, (0, 0), cropped)
    return canvas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', required=True, help='Source image path (any format Pillow reads)')
    ap.add_argument('--output', required=True, help='Destination PNG path')
    ap.add_argument('--low', type=int, default=80, help='Alpha sharpen low threshold (default 80)')
    ap.add_argument('--high', type=int, default=180, help='Alpha sharpen high threshold (default 180)')
    ap.add_argument('--padding', type=int, default=15, help='Transparent padding around watch (default 15)')
    args = ap.parse_args()

    src = Path(args.input)
    dst = Path(args.output)
    if not src.exists():
        print(f"input file not found: {src}", file=sys.stderr)
        sys.exit(1)

    raw = src.read_bytes()
    print(f"input: {len(raw)} bytes", file=sys.stderr)

    # Respect EXIF orientation (phone photos commonly arrive sideways otherwise)
    src_img = Image.open(io.BytesIO(raw))
    src_img = ImageOps.exif_transpose(src_img)
    print(f"after EXIF transpose: {src_img.size}", file=sys.stderr)
    buf = io.BytesIO()
    src_img.save(buf, format='PNG')
    upright_bytes = buf.getvalue()

    print("rembg: removing background...", file=sys.stderr)
    bg_removed_bytes = remove(upright_bytes)
    img = Image.open(io.BytesIO(bg_removed_bytes)).convert('RGBA')
    print(f"after rembg: {img.size}", file=sys.stderr)

    print(f"sharpen: low={args.low} high={args.high}...", file=sys.stderr)
    img = sharpen_alpha(img, low=args.low, high=args.high)

    print(f"trim: padding={args.padding}...", file=sys.stderr)
    img = bbox_trim(img, padding=args.padding)
    print(f"final: {img.size}", file=sys.stderr)

    dst.parent.mkdir(parents=True, exist_ok=True)
    img.save(dst, 'PNG', optimize=True)
    print(f"wrote {dst} ({dst.stat().st_size} bytes)", file=sys.stderr)


if __name__ == '__main__':
    main()
