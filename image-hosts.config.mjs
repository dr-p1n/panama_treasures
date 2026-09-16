/**
 * Remote image hosts allowed by next/image (next.config.mjs -> images.remotePatterns).
 *
 * Deliberately empty. Every image on this site is the client's own, served from
 * /public. The list previously carried the starter template's stock hosts
 * (Unsplash, Pexels, Pixabay and img.rocket.new, which served AI-generated
 * placeholder art). Those were only ever used by the About page collage, now
 * replaced with a real photograph of the store.
 *
 * Keeping the list empty means a stock-photo URL pasted in later fails loudly at
 * build time instead of quietly shipping someone else's image as the client's.
 * Add a host here only when there is a real reason to serve images from it.
 */

export const imageHosts = [];
