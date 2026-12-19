// Pure parts of the per-piece preview (Inventario > Relojes and Joyas y gemas). No DOM here: tested in piece-preview.test.mjs.

/** Where to look for a piece's photo, best first: the one uploaded from the admin, else (watches only) the one the public site serves. */
export function photoSources(item) {
  const urls = [item?.photo?.url, ...(item?.siteImages || [item?.siteImage])].filter((u) => typeof u === 'string' && u);
  return [...new Set(urls)];
}

/** The short lines under the title in the preview window: price, state, details. Empty parts are dropped. */
export function previewLines({ price, statusLabel, detail, badge }) {
  return {
    headline: [price, statusLabel].filter(Boolean).join(' · '),
    detail: detail || '',
    badge: badge || null,
  };
}
