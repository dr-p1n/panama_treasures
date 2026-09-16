'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import AdminCatalog, { type AdminBackend } from '@/app/admin/AdminCatalog';
import { useLanguage } from '@/context/LanguageContext';
import {
  CATALOG_CSV_PATH,
  DEPLOY_STEPS,
  STAGING_BRANCH,
  STATUS_OVERRIDES_PATH,
  useDemo,
} from '../DemoState';
import { C } from '../ui';

// The real admin panel, driven by the in-memory demo store instead of
// /admin/api/*. Not a mock-up of it — the same component file, so anything shown
// here is something the panel already does.

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function PortalCatalog() {
  const { t } = useLanguage();
  const demo = useDemo();

  // The backend identity has to stay stable (AdminCatalog refetches staging
  // whenever it changes), so it reads the live store through a ref.
  const demoRef = useRef(demo);
  demoRef.current = demo;

  const backend = useMemo<AdminBackend>(
    () => ({
      async getStaging() {
        await delay(160);
        const { staged, commits } = demoRef.current;
        const files = new Set(
          staged.map((c) => (c.field === 'status' ? STATUS_OVERRIDES_PATH : CATALOG_CSV_PATH))
        );
        return {
          ok: true,
          status: {
            branchExists: commits.length > 0,
            aheadBy: staged.length,
            files: [...files].map((path) => ({ path, status: 'modified' })),
            commits: staged.map((commit) => ({
              sha: commit.sha,
              message: commit.message,
              author: commit.author,
              date: new Date(commit.at).toISOString(),
            })),
            stagingBranch: STAGING_BRANCH,
          },
        };
      },

      async saveField(watch, field, value) {
        await delay(280);
        return demoRef.current.edit(watch, field, value);
      },

      async promote() {
        await delay(380);
        return demoRef.current.promote();
      },
    }),
    []
  );

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <p style={{ margin: 0, color: C.muted, fontSize: '0.82rem', lineHeight: 1.55, maxWidth: '70ch' }}>
        {t(
          'Cambie un precio y presione Enter, o mueva una pieza a Reservado. El cambio queda en espera hasta que presione «Publicar al sitio» — ahí abajo se ve qué pasa después.',
          'Change a price and press Enter, or move a piece to Reserved. The change stays “pending” until you press “Promote to live” — the timeline below shows what happens after that.'
        )}
      </p>

      {/* Remounted on every completed deploy so the rows pick up the new live
          values the way the real panel does after a rebuild. */}
      <div style={{ margin: '0 -20px' }}>
        <AdminCatalog key={demo.generation} watches={demo.live} backend={backend}>
          <DeployTimeline />
        </AdminCatalog>
      </div>
    </div>
  );
}

function DeployTimeline() {
  const { t, lang } = useLanguage();
  const { deploys } = useDemo();
  const run = deploys[0];
  const [, setTick] = useState(0);

  // Elapsed counter, only while something is running.
  useEffect(() => {
    if (!run || run.done) return;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [run]);

  if (!run) return null;

  const elapsed = Math.max(0, Math.round((Date.now() - run.startedAt) / 1000));

  return (
    <div
      style={{
        marginTop: '12px',
        background: C.panel,
        border: `1px solid ${run.done ? 'rgba(95,208,138,0.35)' : C.borderStrong}`,
        borderRadius: '4px',
        padding: '12px 14px',
      }}
    >
      <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '0.85rem', color: run.done ? C.ok : C.gold }}>
          {run.done
            ? t('Publicado', 'Published')
            : t('Publicando cambios…', 'Publishing changes…')}
        </strong>
        <span style={{ fontSize: '0.72rem', color: C.muted }}>
          {run.commitCount} {t('cambio(s)', 'change(s)')} · {elapsed}s
        </span>
      </div>

      <ol style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: '6px' }}>
        {DEPLOY_STEPS.map((step, index) => {
          const done = run.done || index < run.step;
          const active = !run.done && index === run.step;
          return (
            <li
              key={step.en}
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: '10px',
                fontSize: '0.76rem',
                color: done ? C.text : active ? C.pending : C.faint,
              }}
            >
              <span style={{ width: '14px', flex: '0 0 14px', color: done ? C.ok : active ? C.pending : C.faint }}>
                {done ? '✓' : active ? '•' : '·'}
              </span>
              <span>{lang === 'es' ? step.es : step.en}</span>
              <span
                style={{
                  color: C.faint,
                  fontSize: '0.68rem',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                }}
              >
                {step.detail}
              </span>
            </li>
          );
        })}
      </ol>

      {run.done && (
        <p style={{ margin: '10px 0 0', fontSize: '0.72rem', color: C.muted }}>
          {t(
            'En la demo los valores nuevos aparecen arriba, en este panel. El sitio público no se modificó.',
            'In this demo the new values appear above, in this panel. The public site was not modified.'
          )}
        </p>
      )}
    </div>
  );
}
