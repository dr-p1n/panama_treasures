import { promises as fs } from 'fs';
import path from 'path';
import { notFound } from 'next/navigation';
import { watches, type Watch } from '@/data/watches';
import PhotoReviewClient from './PhotoReviewClient';

export const dynamic = 'force-dynamic';

const CATALOG_DIR = path.join(process.cwd(), 'public/images/watches/catalog');
const STAGING_DIR = path.join(CATALOG_DIR, '_staging');

export type StagedPhoto = {
  slug: string;
  stagedSrc: string;
  currentSrc: string | null;
  currentIsPlaceholder: boolean;
  watch: Pick<Watch, 'brand' | 'model' | 'reference' | 'caseSizeMm' | 'priceUsd'> | null;
};

async function listStaged(): Promise<StagedPhoto[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(STAGING_DIR);
  } catch {
    return [];
  }
  const staged: StagedPhoto[] = [];
  for (const entry of entries) {
    if (!entry.toLowerCase().endsWith('.png')) continue;
    const slug = entry.replace(/\.png$/i, '');
    const watch = watches.find((w) => w.slug === slug) || null;
    const currentRel = `/images/watches/catalog/${slug}.png`;
    const currentAbs = path.join(CATALOG_DIR, `${slug}.png`);
    let currentExists = true;
    try {
      await fs.access(currentAbs);
    } catch {
      currentExists = false;
    }
    const currentIsPlaceholder = !currentExists;
    staged.push({
      slug,
      stagedSrc: `/images/watches/catalog/_staging/${entry}`,
      currentSrc: currentExists ? currentRel : (watch?.images?.[0] ?? null),
      currentIsPlaceholder,
      watch: watch
        ? {
            brand: watch.brand,
            model: watch.model,
            reference: watch.reference,
            caseSizeMm: watch.caseSizeMm,
            priceUsd: watch.priceUsd,
          }
        : null,
    });
  }
  staged.sort((a, b) => a.slug.localeCompare(b.slug));
  return staged;
}

export default async function PhotoReviewPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  const staged = await listStaged();
  return <PhotoReviewClient initialStaged={staged} />;
}
