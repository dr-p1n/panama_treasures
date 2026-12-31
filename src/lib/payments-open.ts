// Can a customer pay on the site? Yes once a provider adapter is configured; until then the screens say it up front and offer WhatsApp.
// Only Yappy has an adapter (PagueloFacil is pending).
import { getProvider } from './payment-providers.ts';

export const onlinePaymentsOpen = (read: (name: string) => string | undefined): boolean => getProvider('yappy', read) !== null;
