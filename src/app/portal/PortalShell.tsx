'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Watch } from '@/data/watches';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { DemoProvider, useDemo } from './DemoState';
import { C } from './ui';

export default function PortalShell({ watches, children }: { watches: Watch[]; children: React.ReactNode }) {
  return (
    <LanguageProvider defaultLang="es" storageKey="pt-admin-lang">
      <DemoProvider watches={watches}>
        <Chrome>{children}</Chrome>
      </DemoProvider>
    </LanguageProvider>
  );
}

function Chrome({ children }: { children: React.ReactNode }) {
  const { t, lang, setLang } = useLanguage();
  const { staged, reset } = useDemo();
  const pathname = usePathname();

  const tabs = [
    { href: '/portal', label: t('Resumen', 'Overview') },
    { href: '/portal/catalog', label: t('Catálogo', 'Catalog'), badge: staged.length || undefined },
    { href: '/portal/jewelry', label: t('Joyería', 'Jewelry') },
    { href: '/portal/insights', label: t('Insights', 'Insights') },
    { href: '/portal/photos', label: t('Fotos', 'Photos') },
    { href: '/portal/audit', label: t('Historial', 'Audit log') },
  ];

  return (
    <div style={{ background: C.bg, minHeight: '100vh', color: C.text, fontFamily: 'system-ui, sans-serif' }}>
      <style>{SHELL_CSS}</style>

      <header className="pt-portal-header">
        <div className="pt-portal-bar">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', minWidth: 0 }}>
            <span style={{ fontWeight: 700, letterSpacing: '0.04em', fontSize: '0.95rem' }}>
              PANAMA TREASURES
            </span>
            <span style={{ color: C.gold, fontSize: '0.75rem', letterSpacing: '0.12em' }}>
              {t('PORTAL INTERNO', 'INTERNAL PORTAL')}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="pt-lang">
              {(['es', 'en'] as const).map((code) => (
                <button
                  key={code}
                  onClick={() => setLang(code)}
                  className={lang === code ? 'on' : ''}
                  type="button"
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
            <button type="button" className="pt-reset" onClick={reset}>
              {t('Reiniciar demo', 'Reset demo')}
            </button>
          </div>
        </div>

        <p className="pt-ribbon">
          <strong>{t('DEMO', 'DEMO')}</strong>{' '}
          {t(
            'Datos y ediciones simulados en el navegador. Nada se escribe en el sitio en vivo ni en el repositorio.',
            'Data and edits are simulated in the browser. Nothing is written to the live site or to the repository.'
          )}
        </p>

        <nav className="pt-tabs">
          {tabs.map((tab) => {
            const active = pathname === tab.href;
            return (
              <Link key={tab.href} href={tab.href} className={active ? 'tab on' : 'tab'}>
                {tab.label}
                {tab.badge ? <span className="tab-badge">{tab.badge}</span> : null}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="pt-portal-main">{children}</main>
    </div>
  );
}

const SHELL_CSS = `
  .pt-portal-header {
    position: sticky; top: 0; z-index: 20;
    background: ${C.bg};
    border-bottom: 1px solid ${C.border};
    padding: 12px 20px 0;
  }
  .pt-portal-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .pt-lang { display: inline-flex; border: 1px solid ${C.border}; border-radius: 4px; overflow: hidden; }
  .pt-lang button {
    background: transparent; border: 0; color: ${C.muted};
    font-size: 0.7rem; letter-spacing: 0.06em; padding: 5px 9px; cursor: pointer;
  }
  .pt-lang button.on { background: ${C.gold}; color: #1a1917; font-weight: 700; }
  .pt-reset {
    background: transparent; border: 1px solid ${C.border}; color: ${C.muted};
    border-radius: 4px; font-size: 0.7rem; padding: 5px 10px; cursor: pointer;
  }
  .pt-reset:hover { color: ${C.text}; border-color: ${C.borderStrong}; }
  .pt-ribbon {
    margin: 10px 0 0; font-size: 0.72rem; color: ${C.pending};
    background: rgba(255,209,102,0.08); border: 1px solid rgba(255,209,102,0.25);
    border-radius: 4px; padding: 6px 10px;
  }
  .pt-ribbon strong { letter-spacing: 0.1em; margin-right: 6px; }
  .pt-tabs { display: flex; gap: 4px; margin-top: 10px; overflow-x: auto; }
  .pt-tabs .tab {
    display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
    padding: 8px 12px; font-size: 0.8rem; color: ${C.muted}; text-decoration: none;
    border-bottom: 2px solid transparent;
  }
  .pt-tabs .tab:hover { color: ${C.text}; }
  .pt-tabs .tab.on { color: ${C.gold}; border-bottom-color: ${C.gold}; }
  .tab-badge {
    background: ${C.pending}; color: #1a1917; font-size: 0.62rem; font-weight: 700;
    border-radius: 9px; padding: 1px 6px;
  }
  .pt-portal-main { padding: 20px; max-width: 1180px; }
`;
