#!/usr/bin/env python3
"""
Normalise every live catalog photo to a square, centred, evenly-padded canvas.

Every watch image on the site is shown in an aspect-square box with
object-cover, so a tall strap shot or a tight bezel crop gets cut off while a
small cutout floats in a sea of padding. This trims each cutout to its visible
pixels and re-seats it on a transparent square so all watches read at the same
visual weight.

Only slugs present in src/data/watches.json are touched. Idempotent.

Usage (after import-catalog-csv.py and the photo extraction):
    python3 scripts/normalize-catalog-photos.py
"""
import json
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parent.parent
CANVAS = 800
FILL = 0.86       # longest side of the watch as a share of the canvas
MAX_UPSCALE = 2.0  # never blow a small source up more than this
ALPHA_FLOOR = 10

# Hand-tuned per piece. Rotation is not idempotent, so run this against freshly
# extracted photos (the extraction step rewrites every file).
FILL_OVERRIDE = {
    'omega-de-ville-vintage': 0.66,
    'omega-de-ville-jeux-d-argent-8332': 0.66,
    'cartier-tank-francaise-2465': 0.66,
    'charriol-happy-sport-28-8950': 0.66,
    'tag-heuer-carrera-cv2a1ac': 0.66,
    'tag-heuer-carrera-war5013': 0.66,
    'omega-seasmaster-120m-2511-21': 0.66,
    'omega-speedmaster-3820-53': 0.66,
}
# Degrees counter-clockwise, plus the share of height trimmed off each end to
# drop the diagonal cut the rotation leaves on a strap that was clipped by the
# source canvas.
ROTATE = {'chopard-celtica-c46': (20, 0.10)}


def normalise(path: Path) -> tuple:
    slug = path.stem
    im = Image.open(path).convert('RGBA')
    if slug in ROTATE:
        angle, trim = ROTATE[slug]
        im = im.rotate(angle, expand=True, resample=Image.BICUBIC)
        bb = im.getchannel('A').point(lambda a: 255 if a > ALPHA_FLOOR else 0).getbbox()
        cut = round((bb[3] - bb[1]) * trim)
        im = im.crop((bb[0], bb[1] + cut, bb[2], bb[3] - cut))
    bbox = im.getchannel('A').point(lambda a: 255 if a > ALPHA_FLOOR else 0).getbbox()
    if bbox:
        im = im.crop(bbox)
    w, h = im.size
    fill = FILL_OVERRIDE.get(slug, FILL)
    scale = min(CANVAS * fill / w, CANVAS * fill / h, MAX_UPSCALE)
    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(im, ((CANVAS - im.width) // 2, (CANVAS - im.height) // 2), im)
    canvas.save(path, optimize=True)
    return (w, h), scale


def main():
    watches = json.loads((REPO / 'src' / 'data' / 'watches.json').read_text())
    done = 0
    for w in watches:
        for rel in w['images']:
            p = REPO / 'public' / rel.lstrip('/')
            if p.suffix == '.png' and 'watches/catalog' in rel and p.exists():
                normalise(p)
                done += 1
    print(f'Normalised {done} photos to {CANVAS}x{CANVAS}')


if __name__ == '__main__':
    main()
