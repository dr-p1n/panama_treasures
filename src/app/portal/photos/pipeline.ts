// Browser port of the two pure-pixel steps in scripts/process-photo.py.
//
// The Python pipeline is: EXIF-transpose -> background removal (rembg) ->
// alpha-sharpen(low=80, high=180) -> bbox-trim(padding=15) -> RGBA PNG.
// Removal is the only step that needs a model; the other two are arithmetic,
// and docs/hosted-admin-phases-2-3-4.md asks for them to be ported to
// TypeScript exactly as written. This file is that port — Phase 3's API route
// should lift these two functions rather than write them again.

export const DEFAULT_LOW = 80;
export const DEFAULT_HIGH = 180;
export const DEFAULT_PADDING = 15;

export interface BBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** alpha <= low -> 0, alpha >= high -> 255, in between scaled linearly. */
export function sharpenAlpha(
  image: ImageData,
  low = DEFAULT_LOW,
  high = DEFAULT_HIGH
): { changed: number } {
  const span = Math.max(1, high - low);
  const data = image.data;
  let changed = 0;

  for (let i = 3; i < data.length; i += 4) {
    const value = data[i];
    let next: number;
    if (value <= low) next = 0;
    else if (value >= high) next = 255;
    else next = Math.trunc(((value - low) * 255) / span);
    if (next !== value) changed++;
    data[i] = next;
  }

  return { changed };
}

/** Bounds of every pixel with a non-zero alpha, or null if the image is empty. */
export function alphaBBox(image: ImageData): BBox | null {
  const { data, width, height } = image;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }

  if (right < 0) return null;
  // Pillow's getbbox() returns an exclusive right/lower edge; match it.
  return { left, top, right: right + 1, bottom: bottom + 1 };
}

export function padBBox(box: BBox, width: number, height: number, padding = DEFAULT_PADDING): BBox {
  return {
    left: Math.max(0, box.left - padding),
    top: Math.max(0, box.top - padding),
    right: Math.min(width, box.right + padding),
    bottom: Math.min(height, box.bottom + padding),
  };
}

export function hasTransparency(image: ImageData): boolean {
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] < 255) return true;
  }
  return false;
}

export function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Draws a source upright and, if needed, scaled down to `maxSide`. */
export async function loadUpright(file: Blob, maxSide = 1600) {
  // imageOrientation: 'from-image' is the browser's EXIF-transpose.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = canvasOf(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { canvas, scale };
}

export function crop(source: HTMLCanvasElement, box: BBox): HTMLCanvasElement {
  const canvas = canvasOf(box.right - box.left, box.bottom - box.top);
  canvas
    .getContext('2d')!
    .drawImage(
      source,
      box.left,
      box.top,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height
    );
  return canvas;
}
