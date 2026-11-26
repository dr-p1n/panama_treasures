'use client';
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { campaigns } from '@/data/campaigns';
import { activePromo } from '@/lib/campaign-logic';

type Lang = 'es' | 'en';

interface LanguageContextType {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (es: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'en',
  setLang: () => {},
  t: (_es, en) => en,
});

// Public site: English by default, then the visitor's saved choice or browser
// language (Spanish while a campaign is promoted, see below). The internal admin and portal pass their own `defaultLang` and
// `storageKey` so they open in Spanish for the owner regardless of the browser's
// language or a visitor's earlier choice on the public site, while still
// remembering an explicit EN/ES toggle. `forceLang` goes further: the language is
// fixed, any saved choice is ignored and `setLang` does nothing (the admin and
// portal are Spanish only).
export function LanguageProvider({
  children,
  defaultLang,
  forceLang,
  storageKey = 'pt-lang',
}: {
  children: ReactNode;
  defaultLang?: Lang;
  forceLang?: Lang;
  storageKey?: string;
}) {
  const [lang, setLangState] = useState<Lang>(forceLang ?? defaultLang ?? 'en');

  useEffect(() => {
    if (forceLang) {
      setLangState(forceLang);
      return;
    }
    let saved: Lang | null = null;
    try {
      saved = localStorage.getItem(storageKey) as Lang | null;
    } catch {
      // Blocked storage: fall through to the default.
    }
    if (saved === 'es' || saved === 'en') {
      setLangState(saved);
    } else if (defaultLang) {
      setLangState(defaultLang);
    } else {
      // While a campaign is on or about to start, a visitor with no saved choice gets Spanish (the shop's own language);
      // the EN/ES toggle still works and is remembered. Outside a campaign: the browser's language, as before.
      const browserLang = navigator.language || '';
      setLangState(activePromo(campaigns, Date.now()) || browserLang.startsWith('es') ? 'es' : 'en');
    }
  }, [defaultLang, forceLang, storageKey]);

  const setLang = (l: Lang) => {
    if (forceLang) return;
    setLangState(l);
    try {
      localStorage.setItem(storageKey, l);
    } catch {
      // Not persisting the choice is not worth breaking the toggle over.
    }
  };

  const t = (es: string, en: string) => lang === 'es' ? es : en;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}