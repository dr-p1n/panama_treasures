// PLACEHOLDER ROWS FOR THE INTERNAL DEMO PORTAL ONLY (/portal/jewelry).
//
// The shop has not given us a jewelry or gemstone inventory. These rows exist so
// the demo can show the same structure the watch catalog has — a photo tile, a
// title and reference, a status, a price, two yes/no flags — before the real
// data does. None of this is imported by the public site, the sitemap, the
// schema layer or the catalog exports, and none of it may be: it is invented.
// When real jewelry data arrives it lives in D1 (docs/gameplan-cloudflare-apps.md,
// Phase 3), not here.
import type { SilhouetteName } from '@/components/Silhouettes';

export interface JewelryPlaceholder {
  id: string;
  /** Fake reference in the same position a watch reference occupies. */
  reference: string;
  silhouette: Extract<SilhouetteName, 'ring' | 'necklace' | 'gem'>;
  titleEs: string;
  titleEn: string;
  /** What the second line of the row says, where a watch shows model · reference. */
  specEs: string;
  specEn: string;
  priceUsd: number;
  status: 'Available' | 'Reserved' | 'Sold';
  hasBox: boolean;
  hasCertificate: boolean;
}

export const JEWELRY_PLACEHOLDERS: JewelryPlaceholder[] = [
  { id: 'jw-demo-01', reference: 'J-001', silhouette: 'ring', titleEs: 'Anillo solitario', titleEn: 'Solitaire ring', specEs: 'Oro 18k · 3.2 g', specEn: 'Gold 18k · 3.2 g', priceUsd: 1200, status: 'Available', hasBox: true, hasCertificate: false },
  { id: 'jw-demo-02', reference: 'J-002', silhouette: 'ring', titleEs: 'Anillo de compromiso', titleEn: 'Engagement ring', specEs: 'Platino · 4.1 g', specEn: 'Platinum · 4.1 g', priceUsd: 2800, status: 'Reserved', hasBox: true, hasCertificate: true },
  { id: 'jw-demo-03', reference: 'J-003', silhouette: 'necklace', titleEs: 'Collar con dije', titleEn: 'Pendant necklace', specEs: 'Oro 14k · 6.8 g', specEn: 'Gold 14k · 6.8 g', priceUsd: 950, status: 'Available', hasBox: false, hasCertificate: false },
  { id: 'jw-demo-04', reference: 'J-004', silhouette: 'necklace', titleEs: 'Cadena eslabón', titleEn: 'Link chain', specEs: 'Oro 18k · 14.5 g', specEn: 'Gold 18k · 14.5 g', priceUsd: 1850, status: 'Available', hasBox: false, hasCertificate: false },
  { id: 'jw-demo-05', reference: 'J-005', silhouette: 'ring', titleEs: 'Argolla', titleEn: 'Band', specEs: 'Oro 14k · 5.0 g', specEn: 'Gold 14k · 5.0 g', priceUsd: 640, status: 'Sold', hasBox: false, hasCertificate: false },
  { id: 'jw-demo-06', reference: 'G-001', silhouette: 'gem', titleEs: 'Piedra suelta', titleEn: 'Loose stone', specEs: 'Piedra suelta · sin montar', specEn: 'Loose stone · unmounted', priceUsd: 3200, status: 'Available', hasBox: false, hasCertificate: true },
  { id: 'jw-demo-07', reference: 'G-002', silhouette: 'gem', titleEs: 'Piedra suelta', titleEn: 'Loose stone', specEs: 'Piedra suelta · sin montar', specEn: 'Loose stone · unmounted', priceUsd: 780, status: 'Available', hasBox: false, hasCertificate: false },
  { id: 'jw-demo-08', reference: 'J-006', silhouette: 'necklace', titleEs: 'Pulsera', titleEn: 'Bracelet', specEs: 'Plata 925 · 18.0 g', specEn: 'Silver 925 · 18.0 g', priceUsd: 320, status: 'Available', hasBox: true, hasCertificate: false },
];
