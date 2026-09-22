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
      { source: '/product/baume-mercier-diagono-m0a08734', destination: '/watches/baume-and-mercier', permanent: true },
      { source: '/product/blancpain-atlantic-ocean-blancpain-x-swatch-so35a100', destination: '/collection', permanent: true },
      { source: '/product/blancpain-atlantic-ocean-so35a100', destination: '/collection', permanent: true },
      { source: '/product/bvlgari-aluminium-al38ta', destination: '/watches/bvlgari', permanent: true },
      { source: '/product/bvlgari-aluminum-al38ta', destination: '/watches/bvlgari', permanent: true },
      { source: '/product/cartier-21-must-de-cartier-1340', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-must-de-cartier-590004', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-must-de-cartier-590005', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-octagon-0906', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-roadster-steel-2510', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-roadster-steel-2510-2', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-ronde-solo-3603', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-santos-2935', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-santos-wssa0018', destination: '/watches/cartier', permanent: true },
      { source: '/product/cartier-vermeil-must-590003', destination: '/watches/cartier', permanent: true },
      { source: '/product/corum-corum-bubble-082-170-20', destination: '/collection', permanent: true },
      { source: '/product/frederique-constant-runabout-fc-360xr6b4-6', destination: '/collection', permanent: true },
      { source: '/product/hamilton-aviation-pilot-pioneer-chrono-khaki-h765120', destination: '/watches/hamilton', permanent: true },
      { source: '/product/hamilton-khaki-automatic-x-wind-h766260', destination: '/watches/hamilton', permanent: true },
      { source: '/product/hamilton-khaki-x-wind-h776860', destination: '/watches/hamilton', permanent: true },
      { source: '/product/hublot-big-bang-301-sm-1170-rx', destination: '/watches/hublot', permanent: true },
      { source: '/product/iwc-aquatimer-automatic-2000-iw356802', destination: '/collection', permanent: true },
      { source: '/product/longines-elegant-l4-309-5', destination: '/watches/longines', permanent: true },
      { source: '/product/longines-hydro-conquest-l4-918-1', destination: '/watches/longines', permanent: true },
      { source: '/product/longines-la-grande-classique-men-l4-766-4', destination: '/watches/longines', permanent: true },
      { source: '/product/omega-constellation-111-25-26-60-58-001', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-constellation-1212-10-00', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-constellation-1277-70-99', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-constellation-1286-75-00', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-constellation-1300-20', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-constellation-168005', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-constellation-396-1070', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-de-ville-796-2379', destination: '/watches/omega', permanent: true },
      { source: '/product/omega-seamaster-aquaterra-231-10-39-61-02-001', destination: '/watches/omega', permanent: true },
      { source: '/product/oris-aquis-date-733-7730-4134-07', destination: '/collection', permanent: true },
      { source: '/product/rolex-datejust-126334', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-datejust-126662', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-deep-sea-116660', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-deepsea-116660', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-explorer-ii-216570', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-gmt-master-1675', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-gmt-master-ii-126710grnr', destination: '/watches/rolex', permanent: true },
      { source: '/product/rolex-lady-datejust-126300', destination: '/watches/rolex', permanent: true },
      { source: '/product/tag-heuer-aquaracer-500m-calibre-wal2122', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-aquaracer-lady-waf1412', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-formula-1-cah101a', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-formula-1-wac1112-0', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-formula-1-wah1110', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-formula-1-wcb2111', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-indy-cah101a', destination: '/watches/tag-heuer', permanent: true },
      { source: '/product/tag-heuer-professional-wm1120', destination: '/watches/tag-heuer', permanent: true },
      // END catalog tombstones
    ];
  },

  webpack(config, { dev }) {
    // The component tagger stamps every element with data-component-* attributes
    // that map it back to its source file. That is useful in the editor and dead
    // weight on the wire: in production it was 53-62% of the HTML of every page
    // — 544KB of the collection page's 878KB. Dev only.
    //
    // The dependency stays installed and keeps working in `npm run dev`; if
    // something turns out to need the attributes on the deployed site, drop the
    // `if (dev)` and they come back.
    if (dev) {
      config.module.rules.push({
        test: /\.(jsx|tsx)$/,
        exclude: [/node_modules/],
        use: [{
          loader: '@dhiwise/component-tagger/nextLoader',
        }],
      });
    }
    return config;
  },
};
export default nextConfig;