'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_GIFT_LIMITS, DEFAULT_WISH_LIMITS, giftLimitsFrom, wishLimitsFrom, type GiftLimits, type WishLimits } from './loyalty-logic';

export interface ShopLimits { gift: GiftLimits; wish: WishLimits }
const DEFAULTS: ShopLimits = { gift: DEFAULT_GIFT_LIMITS, wish: DEFAULT_WISH_LIMITS };

/**
 * The limits the shop set in Admin → Lealtad → Ajustes: what a lingote can be bought for (`gift`) and the wishlist limits (`wish`). Until they arrive
 * (or if the request fails) the screen uses the defaults; the server checks everything against the real ones anyway.
 */
export function useShopLimits(): ShopLimits {
  const [limits, setLimits] = useState<ShopLimits>(DEFAULTS);
  useEffect(() => {
    let alive = true;
    fetch('/api/cuenta/limites')
      .then((r) => r.json())
      .then((out) => {
        const g = out?.limits; const w = out?.wish;
        if (alive && out?.ok && g) setLimits({ gift: giftLimitsFrom(g.minCents, g.maxCents, g.quickCents), wish: wishLimitsFrom(w?.goalMinCents, w?.goalMaxCents, w?.maxOpen, w?.quickCapCents) });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return limits;
}

/** Only the lingote amounts (for /cuenta/regalar). */
export const useGiftLimits = (): GiftLimits => useShopLimits().gift;
