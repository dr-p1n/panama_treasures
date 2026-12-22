'use client';
import React from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';

// Set by the catalog when a watch is opened from it: document.referrer only knows about full page loads, not in-app navigation.
let openedFromCatalog = false;
export const markOpenedFromCatalog = () => {
  openedFromCatalog = true;
};

/** Back arrow beside the watch name. Going back through history returns the
 *  visitor to their place in the catalog — scroll position, filters and all —
 *  which a plain link to /collection would throw away. Someone who landed here
 *  straight from a shared link has no such history, so they get the catalog. */
export default function BackToCollection() {
  const router = useRouter();
  const { t } = useLanguage();

  const goBack = () => {
    const sameOrigin =
      typeof document !== 'undefined' &&
      document.referrer &&
      new URL(document.referrer).origin === window.location.origin;

    if ((openedFromCatalog || sameOrigin) && window.history.length > 1) router.back();
    else router.push('/collection');
  };

  return (
    <button
      type="button"
      onClick={goBack}
      aria-label={t('Volver a la colección', 'Back to the collection')}
      title={t('Volver', 'Back')}
      className="flex-shrink-0 mt-3 w-9 h-9 flex items-center justify-center border border-gold/25 text-offwhite/70 hover:text-gold hover:border-gold/60 transition-colors"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="19" y1="12" x2="5" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </svg>
    </button>
  );
}
