// Single place that knows how this app reads configuration.
//
// This project builds in GitHub Actions and ships via `wrangler pages deploy`,
// so variables set in the Cloudflare Pages dashboard only ever exist as runtime
// bindings — they are never inlined into process.env at build time. Reading
// process.env alone silently returns undefined in production.
//
// process.env stays as a fallback so `next dev` and tests keep working.
import { getRequestContext } from '@cloudflare/next-on-pages';

export function readEnv(name: string): string | undefined {
  try {
    const value = (getRequestContext().env as Record<string, unknown>)[name];
    if (typeof value === 'string' && value) return value;
  } catch {
    // Not running on Cloudflare (next dev, tests) — fall through to process.env.
  }
  return process.env[name] || undefined;
}
