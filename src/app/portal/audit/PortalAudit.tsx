'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { BASE_BRANCH, STAGING_BRANCH, useDemo, type DemoCommit } from '../DemoState';
import { C, timeAgo } from '../ui';

// Phase 4, as specified: the audit log is the commit history, not a second
// database. Undo on a change that is still waiting is a straightforward revert;
// undo after it has gone live is a new commit that puts the old value back,
// which is why the two read differently below.
export default function PortalAudit() {
  const { t, lang } = useLanguage();
  const { commits, deploys, revert } = useDemo();

  const fieldLabel = (field: DemoCommit['field']) =>
    ({
      price: t('Precio', 'Price'),
      status: t('Estado', 'Status'),
      hasBox: t('Caja', 'Box'),
      hasPapers: t('Papeles', 'Papers'),
      photo: t('Foto', 'Photo'),
    })[field];

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <style>{AUDIT_CSS}</style>

      <header>
        <h1 style={{ fontSize: '1.3rem', margin: '0 0 4px' }}>{t('Historial de cambios', 'Change history')}</h1>
        <p style={{ color: C.muted, fontSize: '0.82rem', margin: 0, maxWidth: '66ch', lineHeight: 1.5 }}>
          {t(
            'Quién cambió qué, cuándo, y en qué archivo quedó. Sale del historial de commits del repositorio — no hay un registro aparte que pueda desincronizarse.',
            'Who changed what, when, and which file it landed in. Read from the repository’s commit history — there is no separate log that can drift out of sync.'
          )}
        </p>
      </header>

      {commits.length === 0 ? (
        <p className="pt-empty">
          {t('Todavía no hay cambios en esta sesión. Haga uno en ', 'No changes in this session yet. Make one in ')}
          <Link href="/portal/catalog" style={{ color: C.gold }}>
            {t('Catálogo', 'Catalog')}
          </Link>
          {t(' y vuelva.', ' and come back.')}
        </p>
      ) : (
        <ul className="pt-log">
          {commits.map((commit) => (
            <li key={commit.sha} className={commit.state === 'reverted' ? 'reverted' : undefined}>
              <div className="pt-log-main">
                <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.85rem' }}>{commit.label}</strong>
                  <span style={{ fontSize: '0.72rem', color: C.muted }}>
                    {fieldLabel(commit.field)}: {commit.from} → <b style={{ color: C.text }}>{commit.to}</b>
                  </span>
                </div>
                <div style={{ fontSize: '0.7rem', color: C.faint, marginTop: '3px' }}>
                  {commit.author} · {timeAgo(commit.at, lang)} ·{' '}
                  <code>{commit.sha}</code> · <code>{commit.file}</code>
                </div>
              </div>

              <div className="pt-log-side">
                <span className={`pt-state ${commit.state}`}>
                  {commit.state === 'staged'
                    ? t('En espera', 'Waiting')
                    : commit.state === 'promoted'
                      ? t('En vivo', 'Live')
                      : t('Deshecho', 'Undone')}
                </span>
                {commit.state === 'staged' && (
                  <button type="button" className="pt-undo" onClick={() => revert(commit.sha)}>
                    {t('Deshacer', 'Undo')}
                  </button>
                )}
                {commit.state === 'promoted' && (
                  <span className="pt-hint">
                    {t('deshacer crea un commit nuevo', 'undo writes a new commit')}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <section className="pt-panel">
        <h2 style={{ fontSize: '0.92rem', margin: '0 0 10px' }}>
          {t('Publicaciones', 'Publishes')}
        </h2>
        {deploys.length === 0 ? (
          <p style={{ color: C.faint, fontSize: '0.76rem', margin: 0 }}>
            {t('Ninguna en esta sesión.', 'None in this session.')}
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '7px' }}>
            {deploys.map((run) => (
              <li key={run.id} style={{ fontSize: '0.78rem', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ color: run.done ? C.ok : C.pending }}>{run.done ? '✓' : '•'}</span>
                <span>
                  {run.commitCount} {t('cambio(s)', 'change(s)')} · {STAGING_BRANCH} → {BASE_BRANCH}
                </span>
                <span style={{ color: C.faint }}>{timeAgo(run.startedAt, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const AUDIT_CSS = `
  .pt-panel { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 6px; padding: 16px 18px; }
  .pt-empty { font-size: 0.82rem; color: ${C.muted}; }
  .pt-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .pt-log li {
    display: flex; gap: 12px; justify-content: space-between; align-items: center; flex-wrap: wrap;
    background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 5px; padding: 11px 14px;
  }
  .pt-log li.reverted { opacity: 0.45; text-decoration: line-through; }
  .pt-log code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.66rem; }
  .pt-log-side { display: flex; align-items: center; gap: 10px; }
  .pt-state { font-size: 0.64rem; letter-spacing: 0.06em; text-transform: uppercase; padding: 3px 7px; border-radius: 3px; font-weight: 700; }
  .pt-state.staged { background: rgba(255,209,102,0.14); color: ${C.pending}; }
  .pt-state.promoted { background: rgba(95,208,138,0.14); color: ${C.ok}; }
  .pt-state.reverted { background: rgba(153,153,153,0.14); color: ${C.muted}; }
  .pt-undo {
    background: transparent; border: 1px solid ${C.border}; color: ${C.muted};
    border-radius: 4px; font-size: 0.7rem; padding: 4px 10px; cursor: pointer;
  }
  .pt-undo:hover { color: ${C.text}; border-color: ${C.borderStrong}; }
  .pt-hint { font-size: 0.66rem; color: ${C.faint}; }
`;
