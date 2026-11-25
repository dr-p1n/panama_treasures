'use client';
// The comparison tray of the jewelry catalog. Its own storage key and its own provider: it never touches the watch comparison.
import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';

const STORAGE_KEY = 'pt-compare-jewelry';
export const MAX_JEWELRY_COMPARE = 4;

interface Ctx {
  slugs: string[];
  has: (slug: string) => boolean;
  toggle: (slug: string) => void;
  remove: (slug: string) => void;
  clear: () => void;
  replaceAll: (slugs: string[]) => void;
  loaded: boolean;
  isFull: boolean;
  href: string;
}

const JewelryCompareContext = createContext<Ctx>({
  slugs: [], has: () => false, toggle: () => {}, remove: () => {}, clear: () => {}, replaceAll: () => {}, loaded: false, isFull: false, href: '/jewelry/compare',
});

export const jewelryCompareHref = (slugs: string[]): string => (slugs.length ? `/jewelry/compare?p=${slugs.join(',')}` : '/jewelry/compare');

export function JewelryCompareProvider({ children }: { children: ReactNode }) {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed)) setSlugs(parsed.filter((s) => typeof s === 'string').slice(0, MAX_JEWELRY_COMPARE));
    } catch {
      // Private browsing or blocked storage: carry on empty.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs));
    } catch {
      // The selection still works for this page view.
    }
  }, [slugs, loaded]);

  const toggle = useCallback((slug: string) => setSlugs((cur) => (cur.includes(slug) ? cur.filter((s) => s !== slug) : cur.length >= MAX_JEWELRY_COMPARE ? cur : [...cur, slug])), []);
  const remove = useCallback((slug: string) => setSlugs((cur) => cur.filter((s) => s !== slug)), []);
  const clear = useCallback(() => setSlugs([]), []);
  const replaceAll = useCallback((next: string[]) => setSlugs(Array.from(new Set(next)).slice(0, MAX_JEWELRY_COMPARE)), []);
  const has = useCallback((slug: string) => slugs.includes(slug), [slugs]);

  return (
    <JewelryCompareContext.Provider
      value={{ slugs, has, toggle, remove, clear, replaceAll, loaded, isFull: slugs.length >= MAX_JEWELRY_COMPARE, href: jewelryCompareHref(slugs) }}
    >
      {children}
    </JewelryCompareContext.Provider>
  );
}

export const useJewelryCompare = () => useContext(JewelryCompareContext);
