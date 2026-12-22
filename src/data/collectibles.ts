// Coins, banknotes and medals for the public site (the third catalog; watches are watches.ts, jewelry is jewelry.ts).
// The data is src/data/collectibles.json, which the publish job writes from D1 (scripts/export-collectibles-from-d1.mjs).
// Do not hand-edit the JSON: the next publish replaces it. It is [] until a piece with a photo is published: never put demo rows here.
import raw from './collectibles.json';
import { isListed, relatedCollectibles, sortPieces, type CollectiblePiece } from '@/lib/collectible-catalog';

export const collectibles = raw as CollectiblePiece[];
/** Pieces with a public page, in the catalog's order. */
export const listedCollectibles: CollectiblePiece[] = sortPieces(collectibles.filter(isListed));
export const hasCollectibles = listedCollectibles.length > 0;

export const getCollectibleBySlug = (slug: string): CollectiblePiece | undefined => listedCollectibles.find((p) => p.slug === slug);
export const getRelatedCollectibles = (piece: CollectiblePiece, n = 3): CollectiblePiece[] => relatedCollectibles(collectibles, piece, n);
