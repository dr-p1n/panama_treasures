import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CATALOG_DIR = path.join(process.cwd(), 'public/images/watches/catalog');
const STAGING_DIR = path.join(CATALOG_DIR, '_staging');

function isSafeSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(slug) && slug.length <= 120;
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Disabled in production' }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Body must be an object' }, { status: 400 });
  }
  const { action, slug } = body as { action?: unknown; slug?: unknown };
  if (action !== 'approve' && action !== 'reject') {
    return NextResponse.json({ error: 'action must be "approve" or "reject"' }, { status: 400 });
  }
  if (!isSafeSlug(slug)) {
    return NextResponse.json({ error: 'invalid slug' }, { status: 400 });
  }

  const stagedPath = path.join(STAGING_DIR, `${slug}.png`);
  // Defense-in-depth: confirm resolved path is inside staging dir
  if (!stagedPath.startsWith(STAGING_DIR + path.sep)) {
    return NextResponse.json({ error: 'path traversal blocked' }, { status: 400 });
  }
  try {
    await fs.access(stagedPath);
  } catch {
    return NextResponse.json({ error: `staged file not found: ${slug}.png` }, { status: 404 });
  }

  if (action === 'reject') {
    await fs.unlink(stagedPath);
    return NextResponse.json({ ok: true, action, slug });
  }

  const targetPath = path.join(CATALOG_DIR, `${slug}.png`);
  if (!targetPath.startsWith(CATALOG_DIR + path.sep)) {
    return NextResponse.json({ error: 'path traversal blocked' }, { status: 400 });
  }
  await fs.rename(stagedPath, targetPath);
  return NextResponse.json({ ok: true, action, slug });
}
