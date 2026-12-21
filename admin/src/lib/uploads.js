// Image uploads, pure: what a file really is (by its first bytes, never by the name or the type the browser claims),
// how big it may be, and the name it gets in the media bucket. The bucket write itself is in routes/api.js.
// SVG, GIF and anything else are refused: an SVG can carry script, and the public site has no use for them.

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MEDIA_BASE = 'https://media.panamatreasures.com';

const ascii = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));

/** { type, ext } for a JPEG, PNG, WebP or AVIF by magic bytes; null for everything else. */
export function sniffImage(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG' && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return { type: 'image/png', ext: 'png' };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  // AVIF is an ISO-BMFF file: bytes 4-8 "ftyp", then the major brand "avif" (or "avis" for a sequence).
  if (ascii(bytes, 4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(bytes, 8, 12))) return { type: 'image/avif', ext: 'avif' };
  return null;
}

/** The request body as bytes, or null as soon as it passes `max` (the rest is never read, so a huge upload costs nothing). */
export async function readBounded(request, max = MAX_IMAGE_BYTES) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** First 12 hex characters of the SHA-256 of the bytes: the same picture always gets the same name. */
export async function shortHash(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest.subarray(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** `campaigns/<slug>/<hash>.<ext>` in the bucket, and the public address it is served from. */
export function campaignImageKey(slug, hash, ext) {
  const key = `campaigns/${slug}/${hash}.${ext}`;
  return { key, url: `${MEDIA_BASE}/${key}` };
}

/** `vip/<hash>.<ext>`: pictures for the invite-only menu. Same bucket and host; the name is the content hash, so it cannot be guessed, but anyone holding the link can open it. */
export function vipImageKey(hash, ext) {
  const key = `vip/${hash}.${ext}`;
  return { key, url: `${MEDIA_BASE}/${key}` };
}

/** Watch photos: the importer reads PNG and JPEG headers only, so nothing else is accepted for a piece. */
export const WATCH_PHOTO_EXT = ['jpg', 'png'];

/** The four photos of a watch, in the order of its page: the front (the card cover; the only one required), then the back, a side view and a detail. */
export const WATCH_PHOTO_SIDES = ['front', 'back', 'side', 'detail'];

/**
 * `watches/<slug>/<hash>.<ext>`: the piece's catalog photo (the front); `watches/<slug>/<side>-<hash>.<ext>` for the others (back-, side-, detail-).
 * Content-addressed like the others, so a new photo is a new object.
 */
export function watchPhotoKey(slug, hash, ext, side = 'front') {
  const key = `watches/${slug}/${side === 'front' ? '' : `${side}-`}${hash}.${ext}`;
  return { key, url: `${MEDIA_BASE}/${key}` };
}

/** `collectibles/<slug>/<hash>.<ext>`: the photo of a collectible (the third catalog), content-addressed like the others. */
export function collectiblePhotoKey(slug, hash, ext) {
  const key = `collectibles/${slug}/${hash}.${ext}`;
  return { key, url: `${MEDIA_BASE}/${key}` };
}

/** `jewelry/<slug>/<hash>.<ext>`: the photo of a jewelry or gem piece (the second catalog), content-addressed like the others. */
export function jewelryPhotoKey(slug, hash, ext) {
  const key = `jewelry/${slug}/${hash}.${ext}`;
  return { key, url: `${MEDIA_BASE}/${key}` };
}
