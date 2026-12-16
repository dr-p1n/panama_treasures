// The registry of payment providers. Panama Treasures takes Yappy and PagueloFacil (USD only).
//
// NO ADAPTER EXISTS YET on purpose: how a checkout is created and how a notice is authenticated come from each provider's OFFICIAL documentation and the
// shop's own credentials (sandbox first), and neither has been supplied. Nothing here guesses an endpoint. When an adapter is written it implements
// PaymentProvider (src/lib/payments-logic.ts), reads its secrets with readEnv (never from the browser, never logged) and is returned below; the routes
// and settle() need no change.
import { isProvider, type PaymentProvider, type Provider } from './payments-logic.ts';

const ADAPTERS: Partial<Record<Provider, () => PaymentProvider | null>> = {
  // yappy: () => ...,        // pending: official docs + Yappy Comercial sandbox
  // paguelofacil: () => ..., // pending: official docs + sandbox credentials
};

/** The adapter for a method, or null when it is not available (no adapter yet, or its credentials are not configured). Routes answer `payments_unavailable` on null. */
export function getProvider(method: unknown): PaymentProvider | null {
  if (!isProvider(method)) return null;
  return ADAPTERS[method]?.() ?? null;
}
