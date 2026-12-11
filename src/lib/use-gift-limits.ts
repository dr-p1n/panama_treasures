'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_GIFT_LIMITS, giftLimitsFrom, type GiftLimits } from './loyalty-logic';

/**
 * The amounts a lingote can be bought for, as the shop set them in Admin → Lealtad → Ajustes. Until they arrive (or if the request fails) the screen
 * uses the defaults; the server checks every order against the real ones anyway.
 */
export function useGiftLimits(): GiftLimits {
  const [limits, setLimits] = useState<GiftLimits>(DEFAULT_GIFT_LIMITS);
  useEffect(() => {
    let alive = true;
    fetch('/api/cuenta/limites')
      .then((r) => r.json())
      .then((out) => {
        const l = out?.limits;
        if (alive && out?.ok && l) setLimits(giftLimitsFrom(l.minCents, l.maxCents, l.quickCents));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return limits;
}
