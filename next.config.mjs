import { imageHosts } from './image-hosts.config.mjs';
import { setupDevPlatform } from '@cloudflare/next-on-pages/next-dev';

// Cloudflare Pages dev platform setup
if (process.env.NODE_ENV === 'development') {
  await setupDevPlatform();
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  productionBrowserSourceMaps: true,
  distDir: process.env.DIST_DIR || '.next',
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: imageHosts,
    minimumCacheTTL: 60,
    loader: 'custom',
    loaderFile: './src/lib/image-loader.ts',
  },
  async redirects() {
    // NOTE: next-on-pages on Cloudflare Pages routes EVERY request through the
    // Worker (_routes.json has "include": ["/*"]), so Cloudflare's static
    // _redirects file is NOT consulted for app routes. Redirects MUST live here
    // to actually fire in production.
    //
    // The catalog tombstone block is kept in sync with public/_redirects by
    // scripts/import-catalog-csv.py — when a slug disappears from the catalog,
    // the importer adds an entry both there AND here (TODO: automate the JS
    // side). The block below mirrors public/_redirects' managed section.
    return [
      { source: '/homepage', destination: '/', permanent: true },
      // BEGIN catalog tombstones (mirror of public/_redirects managed block)
      { source: '/product/cartier-ronde-solo-3603', destination: '/watches/cartier', permanent: true },
      { source: '/product/rolex-datejust-16000', destination: '/watches/rolex', permanent: true },
      // END catalog tombstones
    ];
  },

  webpack(config) {
    config.module.rules.push({
      test: /\.(jsx|tsx)$/,
      exclude: [/node_modules/],
      use: [{
        loader: '@dhiwise/component-tagger/nextLoader',
      }],
    });
    return config;
  },
};
export default nextConfig;