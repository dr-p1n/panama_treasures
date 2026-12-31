'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_COPY, resolveCopy, type ClientCopy } from './client-copy-logic';
import { DEFAULT_GIFT_LIMITS, DEFAULT_WISH_LIMITS, giftLimitsFrom, wishLimitsFrom, type GiftLimits, type WishLimits } from './loyalty-logic';

export interface ShopLimits { gift: GiftLimits; wish: WishLimits; copy: ClientCopy; yappyScript: string | null }
const DEFAULTS: ShopLimits = { gift: DEFAULT_GIFT_LIMITS, wish: DEFAULT_WISH_LIMITS, copy: DEFAULT_COPY, yappyScript: null };

/**
 * The limits the shop set in Admin → Lealtad → Ajustes: what a lingote can be bought for (`gift`) and the wishlist limits (`wish`), plus the texts it
 * edited in Admin → Lealtad → Textos (`copy`: the shop's text, or the draft when none). Until they arrive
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
        if (alive && out?.ok && g) setLimits({ gift: giftLimitsFrom(g.minCents, g.maxCents, g.quickCents), wish: wishLimitsFrom(w?.goalMinCents, w?.goalMaxCents, w?.maxOpen, w?.quickCapCents), copy: resolveCopy(out?.copy), yappyScript: typeof out?.yappyScript === 'string' ? out.yappyScript : null });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return limits;
}

/** Only the lingote amounts (for /cuenta/regalar). */
export const useGiftLimits = (): GiftLimits => useShopLimits().gift;

