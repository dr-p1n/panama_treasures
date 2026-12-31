// The registry of payment providers. Panama Treasures takes Yappy and PagueloFacil (USD only).
//
// Yappy is wired (src/lib/yappy.ts). It answers null, so payments stay off, unless YAPPY_MERCHANT_ID, YAPPY_SECRET_KEY, YAPPY_DOMAIN and YAPPY_ENV
// ("prod" | "uat") are all set. Secrets are never sent to the browser, never logged. PagueloFacil has no adapter yet.
import { isProvider, type PaymentProvider, type Provider } from './payments-logic.ts';
import { createYappyProvider, readYappyConfig } from './yappy.ts';

/** How the caller reads configuration (routes pass readEnv), so this module also loads under `node --test`. */
type ReadEnv = (name: string) => string | undefined;

const ADAPTERS: Partial<Record<Provider, (read: ReadEnv) => PaymentProvider | null>> = {
  yappy: (read) => {
    const config = readYappyConfig(read);
    return config ? createYappyProvider(config) : null;
  },
  // paguelofacil: (read) => ..., // pending: official docs + sandbox credentials
};

/** The adapter for a method, or null when it is not available (no adapter yet, or its credentials are not configured). Routes answer `payments_unavailable` on null. */
export function getProvider(method: unknown, read: ReadEnv): PaymentProvider | null {
  if (!isProvider(method)) return null;
  return ADAPTERS[method]?.(read) ?? null;
}
