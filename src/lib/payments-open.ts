// Can a customer pay on the site? Not yet: no Yappy or PagueloFacil adapter exists, so the screens say it up front and offer WhatsApp.
// WHEN THE ADAPTERS ARRIVE (the registry `payment-providers.ts`, today on staging): answer from it here, or the screens will keep saying payments are closed.
export const onlinePaymentsOpen = (): boolean => false;
