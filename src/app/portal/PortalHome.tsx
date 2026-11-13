'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { useDemo, BASE_BRANCH, STAGING_BRANCH } from './DemoState';
import { C, money } from './ui';

// The page Julio opens first in a meeting: what the panel is, what it already
// does, and exactly what is still switched off — with the blockers named so the
// conversation is about a decision, not about a demo that mysteriously stops.
export default function PortalHome() {
  const { t } = useLanguage();
  const { live, staged, commits } = useDemo();

  const stats = useMemo(() => {
    const available = live.filter((w) => w.status === 'Available');
    return {
      listings: live.length,
      available: available.length,
      reserved: live.filter((w) => w.status === 'Reserved').length,
      sold: live.filter((w) => w.status === 'Sold').length,
      brands: new Set(live.map((w) => w.brand)).size,
      stockValue: available.reduce((sum, w) => sum + w.priceUsd, 0),
    };
  }, [live]);

  const modules = [
    {
      href: '/portal/catalog',
      title: t('Catálogo', 'Catalog'),
      state: 'built' as const,
      stateLabel: t('Construido', 'Built'),
      body: t(
        `Editar precio, estado, caja y papeles de las ${stats.listings} piezas. Cada cambio queda en espera y sale al sitio solo cuando se promueve.`,
        `Edit price, status, box and papers across all ${stats.listings} pieces. Every change waits on staging and reaches the site only when promoted.`
      ),
    },
    {
      href: '/portal/jewelry',
      title: t('Joyería y gemas', 'Jewelry & gemstones'),
      state: 'mock' as const,
      stateLabel: t('Maqueta', 'Placeholder'),
      body: t(
        'La misma estructura que el catálogo de relojes, con piezas de ejemplo inventadas. Todavía no hay inventario de joyería ni forma de publicarlo.',
        'The same structure as the watch catalog, with invented sample pieces. There is no jewelry inventory yet and no way to publish it.'
      ),
    },
    {
      href: '/portal/insights',
      title: t('Reportes e insights', 'Reports & insights'),
      state: 'spec' as const,
      stateLabel: t('Especificado', 'Specified'),
      body: t(
        'Qué pieza genera consultas, cuántas terminan en venta, y cuánto tarda. Requiere crear la base D1 de consultas.',
        'Which piece draws enquiries, how many close, and how long that takes. Needs the D1 enquiries database created.'
      ),
    },
    {
      href: '/portal/photos',
      title: t('Fotos', 'Photos'),
      state: 'next' as const,
      stateLabel: t('Fase 3', 'Phase 3'),
      body: t(
        'Subir una foto del mostrador y que salga recortada sobre fondo transparente, igual que el proceso manual de hoy.',
        'Upload a counter photo and get it cut out on a transparent background, matching today’s manual process.'
      ),
    },
    {
      href: '/portal/audit',
      title: t('Historial', 'Audit log'),
      state: 'next' as const,
      stateLabel: t('Fase 4', 'Phase 4'),
      body: t(
        'Quién cambió qué y cuándo, con deshacer por cambio. Sale del historial de commits, no de otra base de datos.',
        'Who changed what and when, with per-change undo. Read from commit history, not from another database.'
      ),
    },
  ];

  const blockers = [
    {
      what: t('Aplicación de Cloudflare Access para /admin', 'Cloudflare Access application for /admin'),
      who: t('Cuenta de Cloudflare de Dario', 'Dario’s Cloudflare account'),
      why: t(
        'Sin esto el panel real responde 403. Es el login: define quién entra.',
        'Without it the real panel answers 403. This is the login: it decides who gets in.'
      ),
    },
    {
      what: 'CF_ACCESS_TEAM_DOMAIN · CF_ACCESS_AUD · GITHUB_TOKEN',
      who: t('Variables de producción en Cloudflare Pages', 'Production variables on Cloudflare Pages'),
      why: t(
        'Se aplican por deployment: hay que redeployar después de agregarlas.',
        'They bind per deployment: a redeploy is required after adding them.'
      ),
    },
    {
      what: t('Base de datos D1 «enquiries» + binding DB', 'D1 database “enquiries” + DB binding'),
      who: t('Cuenta de Cloudflare de Dario', 'Dario’s Cloudflare account'),
      why: t(
        'Los botones de WhatsApp ya pasan por /api/go/whatsapp; hoy el registro no se guarda en ningún lado.',
        'The WhatsApp buttons already route through /api/go/whatsapp; today the log has nowhere to land.'
      ),
    },
  ];

  return (
    <div style={{ display: 'grid', gap: '22px' }}>
      <section>
        <h1 style={{ fontSize: '1.45rem', margin: '0 0 6px' }}>
          {t('El panel de Panama Treasures', 'The Panama Treasures panel')}
        </h1>
        <p style={{ color: C.muted, fontSize: '0.88rem', margin: 0, maxWidth: '64ch', lineHeight: 1.55 }}>
          {t(
            'El sitio ya está en vivo. Esto es lo que está detrás: el catálogo se edita desde el navegador, cada cambio queda registrado, y el sitio se reconstruye solo. Aquí puede tocarse todo sin riesgo — nada de lo que haga en este portal llega al sitio público.',
            'The site is already live. This is what sits behind it: the catalog is edited from the browser, every change is recorded, and the site rebuilds itself. Everything here is safe to click — nothing you do in this portal reaches the public site.'
          )}
        </p>
      </section>

      <section className="pt-stat-row">
        <Stat label={t('Piezas en catálogo', 'Pieces in catalog')} value={String(stats.listings)} />
        <Stat label={t('Disponibles', 'Available')} value={String(stats.available)} tone={C.ok} />
        <Stat label={t('Reservadas', 'Reserved')} value={String(stats.reserved)} tone={C.pending} />
        <Stat label={t('Vendidas', 'Sold')} value={String(stats.sold)} />
        <Stat label={t('Marcas', 'Brands')} value={String(stats.brands)} />
        <Stat label={t('Valor en vitrina', 'Value on display')} value={money(stats.stockValue)} tone={C.gold} />
      </section>

      <section className="pt-card-grid">
        {modules.map((module) => (
          <Link key={module.href} href={module.href} className="pt-module">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'start' }}>
              <h2 style={{ fontSize: '1rem', margin: 0 }}>{module.title}</h2>
              <span className={`pt-chip ${module.state}`}>{module.stateLabel}</span>
            </div>
            <p style={{ color: C.muted, fontSize: '0.8rem', margin: '8px 0 0', lineHeight: 1.5 }}>
              {module.body}
            </p>
          </Link>
        ))}
      </section>

      <section className="pt-panel">
        <h2 style={{ fontSize: '0.95rem', margin: '0 0 4px' }}>
          {t('Cómo llega un cambio al sitio', 'How a change reaches the site')}
        </h2>
        <p style={{ color: C.faint, fontSize: '0.75rem', margin: '0 0 14px' }}>
          {t(
            'El mismo camino para un precio, un estado o una foto.',
            'The same path for a price, a status or a photo.'
          )}
        </p>
        <ol className="pt-flow">
          <li>
            <strong>{t('Edición en el panel', 'Edit in the panel')}</strong>
            <span>{t('Un campo a la vez, guardado al instante', 'One field at a time, saved instantly')}</span>
          </li>
          <li>
            <strong>{t('Queda en espera', 'Waits on staging')}</strong>
            <span>{STAGING_BRANCH}</span>
          </li>
          <li>
            <strong>{t('Promover a vivo', 'Promote to live')}</strong>
            <span>{t(`Merge a ${BASE_BRANCH}`, `Merge into ${BASE_BRANCH}`)}</span>
          </li>
          <li>
            <strong>{t('Reconstrucción automática', 'Automatic rebuild')}</strong>
            <span>{t('Importador + build + deploy', 'Importer + build + deploy')}</span>
          </li>
          <li>
            <strong>{t('En vivo', 'Live')}</strong>
            <span>panamatreasures.com</span>
          </li>
        </ol>
        {(staged.length > 0 || commits.length > 0) && (
          <p style={{ color: C.pending, fontSize: '0.75rem', margin: '12px 0 0' }}>
            {t(
              `En esta sesión de demo: ${commits.length} cambio(s) registrados, ${staged.length} en espera.`,
              `In this demo session: ${commits.length} change(s) recorded, ${staged.length} waiting.`
            )}
          </p>
        )}
      </section>

      <section className="pt-panel">
        <h2 style={{ fontSize: '0.95rem', margin: '0 0 4px' }}>
          {t('Qué falta para encenderlo de verdad', 'What is still switched off')}
        </h2>
        <p style={{ color: C.faint, fontSize: '0.75rem', margin: '0 0 14px' }}>
          {t(
            'Construido y desplegado, esperando accesos de cuenta. Ninguno es trabajo de desarrollo.',
            'Built and deployed, waiting on account access. None of these is development work.'
          )}
        </p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
          {blockers.map((blocker) => (
            <li key={blocker.what} className="pt-blocker">
              <div style={{ fontSize: '0.83rem', fontWeight: 600 }}>{blocker.what}</div>
              <div style={{ fontSize: '0.72rem', color: C.gold, margin: '2px 0 4px' }}>{blocker.who}</div>
              <div style={{ fontSize: '0.75rem', color: C.muted, lineHeight: 1.45 }}>{blocker.why}</div>
            </li>
          ))}
        </ul>
      </section>

      <style>{HOME_CSS}</style>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="pt-stat">
      <div style={{ fontSize: '1.15rem', fontWeight: 700, color: tone ?? C.text }}>{value}</div>
      <div style={{ fontSize: '0.68rem', color: C.muted, marginTop: '2px' }}>{label}</div>
    </div>
  );
}

const HOME_CSS = `
  .pt-stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: 10px; }
  .pt-stat { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 12px 14px; }
  .pt-card-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
  .pt-module {
    display: block; text-decoration: none; color: ${C.text};
    background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 16px 18px;
    transition: border-color 120ms ease, transform 120ms ease;
  }
  .pt-module:hover { border-color: ${C.borderStrong}; transform: translateY(-1px); }
  .pt-chip {
    font-size: 0.62rem; letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap;
    padding: 3px 7px; border-radius: 3px; font-weight: 700;
  }
  .pt-chip.built { background: rgba(95,208,138,0.14); color: ${C.ok}; }
  .pt-chip.spec { background: rgba(138,180,248,0.14); color: ${C.info}; }
  .pt-chip.mock { background: rgba(255,209,102,0.14); color: ${C.pending}; }
  .pt-chip.next { background: rgba(153,153,153,0.14); color: ${C.muted}; }
  .pt-panel { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 16px 18px; }
  .pt-flow { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; counter-reset: step; }
  .pt-flow li {
    background: ${C.panelAlt}; border: 1px solid ${C.border}; border-radius: 5px; padding: 10px 12px;
    display: grid; gap: 3px; counter-increment: step; position: relative;
  }
  .pt-flow li::before {
    content: counter(step); color: ${C.gold}; font-size: 0.62rem; font-weight: 700; letter-spacing: 0.08em;
  }
  .pt-flow strong { font-size: 0.8rem; font-weight: 600; }
  .pt-flow span { font-size: 0.7rem; color: ${C.muted}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .pt-blocker { background: ${C.panelAlt}; border: 1px solid ${C.border}; border-radius: 5px; padding: 10px 12px; }
`;
