const WHATSAPP_CHANNELS = ['card', 'product-detail', 'float', 'footer', 'home', 'sell-to-us', 'compare', 'campaign', 'sold-piece', 'jewelry-card', 'jewelry-detail', 'jewelry-compare', 'consulta-digital', 'collectible-card', 'collectible-detail'] as const;
export type WhatsAppChannel = typeof WHATSAPP_CHANNELS[number];

interface TrackedWhatsAppParams {
  itemId?: string;
  itemSlug?: string;
  channel: WhatsAppChannel;
  message: string;
  /** The campaign page the click came from (`cmp-001`), so the admin can count clicks per campaign. Only the 'campaign' channel sends it. */
  campaignId?: string;
}

// Routes every WhatsApp CTA through /api/go/whatsapp so the click gets logged
// against the item that generated it before redirecting to wa.me.
export function trackedWhatsAppHref({ itemId, itemSlug, channel, message, campaignId }: TrackedWhatsAppParams): string {
  const params = new URLSearchParams({ channel, msg: message });
  if (itemId) params.set('item', itemId);
  if (itemSlug) params.set('slug', itemSlug);
  if (campaignId) params.set('campaign', campaignId);
  return `/api/go/whatsapp?${params.toString()}`;
}
