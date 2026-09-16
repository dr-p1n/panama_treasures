'use client';
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';

const STORAGE_KEY = 'pt-compare';

/** Four columns is the most that stays readable on a laptop and scrollable on a
 *  phone. Past that a comparison stops helping anyone choose. */
export const MAX_COMPARE = 4;

interface CompareContextType {
  slugs: string[];
  has: (slug: string) => boolean;
  toggle: (slug: string) => void;
  remove: (slug: string) => void;
  clear: () => void;
  /** Adopt a selection wholesale — used by /compare to take over the one in the URL. */
  replaceAll: (slugs: string[]) => void;
  /** False until localStorage has been read. Anything that writes the selection
   *  on mount must wait for this, or the provider's own load will clobber it. */
  loaded: boolean;
  isFull: boolean;
  /** Shareable link for the current selection — the point of the whole feature. */
  href: string;
}

const CompareContext = createContext<CompareContextType>({
  slugs: [],
  has: () => false,
  toggle: () => {},
  remove: () => {},
  clear: () => {},
  replaceAll: () => {},
  loaded: false,
  isFull: false,
  href: '/compare',
});

export function compareHref(slugs: string[]): string {
  return slugs.length ? `/compare?w=${slugs.join(',')}` : '/compare';
}

export function CompareProvider({ children }: { children: ReactNode }) {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Read once on mount — the server has no idea what this visitor picked.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSlugs(parsed.filter((s) => typeof s === 'string').slice(0, MAX_COMPARE));
        }
      }
    } catch {
      // Private browsing, cleared storage, blocked cookies — carry on empty.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return; // don't clobber stored state with the initial empty array
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs));
    } catch {
      // Nothing to do; the selection still works for this page view.
    }
  }, [slugs, loaded]);

  const has = useCallback((slug: string) => slugs.includes(slug), [slugs]);

  const toggle = useCallback((slug: string) => {
    setSlugs((prev) =>
      prev.includes(slug)
        ? prev.filter((s) => s !== slug)
        : prev.length >= MAX_COMPARE
          ? prev // silently ignoring would be worse; the toggle is disabled at the cap
          : [...prev, slug]
    );
  }, []);

  const remove = useCallback((slug: string) => {
    setSlugs((prev) => prev.filter((s) => s !== slug));
  }, []);

  const clear = useCallback(() => setSlugs([]), []);

  const replaceAll = useCallback(
    (next: string[]) => setSlugs(next.filter((s) => typeof s === 'string').slice(0, MAX_COMPARE)),
    []
  );

  return (
    <CompareContext.Provider
      value={{
        slugs,
        has,
        toggle,
        remove,
        clear,
        replaceAll,
        loaded,
        isFull: slugs.length >= MAX_COMPARE,
        href: compareHref(slugs),
      }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare() {
  return useContext(CompareContext);
}
