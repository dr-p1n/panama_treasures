// Jewelry and gems for the public site (the second catalog; watches are src/data/watches.ts).
// The data is src/data/jewelry.json, which the publish job writes from D1 (scripts/export-jewelry-from-d1.mjs).
// Do not hand-edit the JSON: the next publish replaces it. It is [] until the shop has loaded real pieces: never put demo rows here
// (the portal's demo rows live in jewelry-placeholder.ts and must not reach the public site).
import raw from './jewelry.json';
import { isListed, relatedJewelry, sortPieces, type JewelryPiece } from '@/lib/jewelry-catalog';

export const jewelry = raw as JewelryPiece[];
/** Pieces with a public page, in the catalog's order. */
export const listedJewelry: JewelryPiece[] = sortPieces(jewelry.filter(isListed));
export const hasJewelry = listedJewelry.length > 0;
// The header reads src/data/jewelry-count.json (also written by the export) so that the whole list is not bundled into every page.

export const getJewelBySlug = (slug: string): JewelryPiece | undefined => listedJewelry.find((p) => p.slug === slug);
export const getRelatedJewelry = (piece: JewelryPiece, n = 3): JewelryPiece[] => relatedJewelry(jewelry, piece, n);
