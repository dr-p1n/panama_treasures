'use client';
// The campaign price of a piece in the catalog pages, decided in the browser. One shared clock (30 s) for every card on
// the page, so 80 cards do not run 80 timers. Before the first client render, and for visitors without JavaScript, the
// catalog price shows alone: that is also what a search engine reads in the page.
import { useSyncExternalStore } from 'react';
import { campaigns } from '@/data/campaigns';
import { liveOffer, type LiveOffer } from '@/lib/campaign-logic';

const listeners = new Set<() => void>();
let now = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const tick = () => { now = Math.floor(Date.now() / 30_000) * 30_000; listeners.forEach((l) => l()); };

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) { tick(); timer = setInterval(tick, 30_000); }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) { clearInterval(timer); timer = null; }
  };
}
const snapshot = () => now;
const server = () => 0;

/** The live campaign offer for a piece id, or null. */
export function useLiveOffer(id: string, catalogPriceUsd: number): LiveOffer | null {
  const t = useSyncExternalStore(subscribe, snapshot, server);
  if (!t) return null;
  return liveOffer(campaigns, t, id, catalogPriceUsd);
}
