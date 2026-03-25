'use client';
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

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

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    // Always determine language from browser — no manual toggle or localStorage
    const browserLang = navigator.language || navigator.languages?.[0] || '';
    setLangState(browserLang.startsWith('es') ? 'es' : 'en');
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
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