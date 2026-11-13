'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Watch } from '@/data/watches';
import { useLanguage } from '@/context/LanguageContext';
import catalogSource from '../../../scripts/_catalog-source.json';

// One in-memory session shared by every portal module.
//
// Nothing here touches the network. An edit made in the catalog module shows up
// in the audit log and in the deploy timeline because they all read this store —
// which is the point of the demo: the panel is one system, not four screens.
//
// The rules encoded below (price band, SI/NO cells, commit message shape, which
// file each field lives in) mirror src/app/admin/api/watches/[id]/route.ts. When
// that route changes, this has to change with it or the demo starts promising
// behaviour the real panel does not have.

// 'photo' is staged by the photo module; it has no cell in the CSV, it is a
// file written to the catalog image folder on the same staging branch.
export type EditField = 'price' | 'status' | 'hasBox' | 'hasPapers' | 'photo';

const MIN_PRICE = 50;
const MAX_PRICE = 50000;

export const CATALOG_CSV_PATH: string = catalogSource.csv;
export const STATUS_OVERRIDES_PATH = 'scripts/_status-overrides.json';
export const STAGING_BRANCH = 'catalog-staging';
export const BASE_BRANCH = 'main';
export const DEMO_OPERATOR = 'dario@panamatreasures.com';

export interface DemoCommit {
  sha: string;
  watchId: string;
  slug: string;
  label: string;
  field: EditField;
  from: string;
  to: string;
  message: string;
  file: string;
  author: string;
  at: number;
  state: 'staged' | 'promoted' | 'reverted';
}

export interface DeployRun {
  id: number;
  startedAt: number;
  commitCount: number;
  step: number;
  done: boolean;
}

// The five things that actually happen between "Promote to live" and the new
// price being on the site. Timings are indicative, not measured.
export const DEPLOY_STEPS: { es: string; en: string; detail: string }[] = [
  {
    es: 'Merge de catalog-staging a main',
    en: 'Merge catalog-staging into main',
    detail: 'GitHub API · POST /repos/:owner/:repo/merges',
  },
  {
    es: 'Reimportar el catálogo (CSV → watches.ts)',
    en: 'Re-import the catalog (CSV → watches.ts)',
    detail: 'regenerate-catalog.yml · scripts/import-catalog-csv.py',
  },
  {
    es: 'Build de Next.js',
    en: 'Next.js build',
    detail: 'deploy.yml · npm run pages:build',
  },
  {
    es: 'Deploy a Cloudflare Pages',
    en: 'Deploy to Cloudflare Pages',
    detail: 'wrangler pages deploy · panamatreasures-ecommerce',
  },
  {
    es: 'En vivo en panamatreasures.com',
    en: 'Live on panamatreasures.com',
    detail: 'Cache purge + edge propagation',
  },
];

const STEP_MS = 1500;

export interface SaveOutcome {
  ok: boolean;
  value?: string;
  changed?: boolean;
  message?: string;
}

interface DemoContextValue {
  base: Watch[];
  /** The catalog as the public site currently renders it, in this demo session. */
  live: Watch[];
  commits: DemoCommit[];
  staged: DemoCommit[];
  deploys: DeployRun[];
  /** Bumped whenever promoted edits land, so the catalog panel can remount clean. */
  generation: number;
  /** Bumped only by "Reset demo", so modules with their own state (jewelry) can clear it too. */
  resets: number;
  edit: (watch: Watch, field: EditField, value: string | boolean) => SaveOutcome;
  stagePhoto: (watch: Watch, detail: string) => void;
  promote: () => { ok: boolean; message: string };
  revert: (sha: string) => void;
  reset: () => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function useDemo(): DemoContextValue {
  const value = useContext(DemoContext);
  if (!value) throw new Error('useDemo must be used inside <DemoProvider>');
  return value;
}

function priceCell(amount: number): string {
  // Matches the June catalog's own style ($1700, no cents, no grouping); the
  // real route derives this from the cell it is replacing.
  return `$${Math.round(amount)}`;
}

function siNo(value: boolean): string {
  return value ? 'SI' : 'NO';
}

function fakeSha(): string {
  return Math.random().toString(16).slice(2, 9);
}

const STORAGE_KEY = 'pt-portal-demo';

export function DemoProvider({ watches, children }: { watches: Watch[]; children: React.ReactNode }) {
  const [overrides, setOverrides] = useState<Record<string, Partial<Watch>>>({});
  const [commits, setCommits] = useState<DemoCommit[]>([]);
  const [deploys, setDeploys] = useState<DeployRun[]>([]);
  const [generation, setGeneration] = useState(0);
  const [resets, setResets] = useState(0);
  // Messages shown to the user follow the portal language; read through a ref so
  // the memoised callbacks below keep a stable identity.
  const { lang } = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;
  const tr = (es: string, en: string) => (langRef.current === 'es' ? es : en);
  const [restored, setRestored] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Survive a reload during a meeting. sessionStorage, not localStorage: the
  // demo should start clean in a new tab, and "Reset demo" should mean it.
  // Restored after mount so the server-rendered markup still hydrates cleanly.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          overrides: Record<string, Partial<Watch>>;
          commits: DemoCommit[];
          deploys: DeployRun[];
        };
        setOverrides(parsed.overrides ?? {});
        setCommits(parsed.commits ?? []);
        // A deploy that was mid-flight has no timers any more; show it finished
        // rather than frozen on step 3.
        setDeploys((parsed.deploys ?? []).map((d) => ({ ...d, done: true, step: DEPLOY_STEPS.length - 1 })));
        setGeneration((g) => g + 1);
      }
    } catch {
      // Private mode, blocked storage: the demo just starts empty.
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ overrides, commits, deploys }));
    } catch {
      // Not being able to persist is not worth interrupting a demo over.
    }
  }, [restored, overrides, commits, deploys]);

  const live = useMemo(
    () => watches.map((w) => (overrides[w.id] ? { ...w, ...overrides[w.id] } : w)),
    [watches, overrides]
  );

  const staged = useMemo(() => commits.filter((c) => c.state === 'staged'), [commits]);

  const edit = useCallback<DemoContextValue['edit']>((watch, field, value) => {
    const label = `${watch.brand} ${watch.model}`.trim();

    if (field === 'price') {
      const raw = String(value ?? '').replace(/[$,\s]/g, '');
      const amount = Number(raw);
      if (!raw || !Number.isFinite(amount)) {
        return { ok: false, message: tr(`El precio debe ser numérico (recibido: "${String(value)}").`, `Price must be numeric, got "${String(value)}".`) };
      }
      if (amount < MIN_PRICE || amount > MAX_PRICE) {
        return {
          ok: false,
          message: tr(
            `El precio debe estar entre $${MIN_PRICE} y $${MAX_PRICE.toLocaleString('en-US')}. El importador del catálogo descarta las filas fuera de ese rango, así que la pieza desaparecería del sitio en lugar de cambiar de precio.`,
            `Price must be between $${MIN_PRICE} and $${MAX_PRICE.toLocaleString('en-US')}. The catalog importer drops rows outside that range, so this piece would disappear from the site instead of being repriced.`
          ),
        };
      }
      if (amount === watch.priceUsd) {
        return { ok: true, changed: false, value: priceCell(amount), message: tr('Ya tiene ese valor.', 'Already set to that value.') };
      }
      const from = priceCell(watch.priceUsd);
      const to = priceCell(amount);
      setCommits((prev) => [
        {
          sha: fakeSha(),
          watchId: watch.id,
          slug: watch.slug,
          label,
          field,
          from,
          to,
          message: `admin: ${watch.brand} ${watch.reference} price ${from} -> ${to} (${DEMO_OPERATOR})`,
          file: CATALOG_CSV_PATH,
          author: DEMO_OPERATOR,
          at: Date.now(),
          state: 'staged',
        },
        ...prev,
      ]);
      return { ok: true, changed: true, value: to };
    }

    if (field === 'status') {
      const next = String(value);
      if (next === watch.status) {
        return { ok: true, changed: false, value: next, message: tr(`Ya está ${({ Available: 'Disponible', Reserved: 'Reservado', Sold: 'Vendido' } as Record<string, string>)[next] ?? next}.`, `Already ${next}.`) };
      }
      setCommits((prev) => [
        {
          sha: fakeSha(),
          watchId: watch.id,
          slug: watch.slug,
          label,
          field,
          from: watch.status,
          to: next,
          message: `admin: ${watch.slug} status ${watch.status} -> ${next} (${DEMO_OPERATOR})`,
          file: STATUS_OVERRIDES_PATH,
          author: DEMO_OPERATOR,
          at: Date.now(),
          state: 'staged',
        },
        ...prev,
      ]);
      return { ok: true, changed: true, value: next };
    }

    const next = value === true || value === 'SI' || value === 'true';
    const current = field === 'hasBox' ? watch.hasBox : watch.hasPapers;
    if (next === current) {
      return { ok: true, changed: false, value: siNo(next), message: tr('Ya tiene ese valor.', 'Already set to that value.') };
    }
    setCommits((prev) => [
      {
        sha: fakeSha(),
        watchId: watch.id,
        slug: watch.slug,
        label,
        field,
        from: siNo(current),
        to: siNo(next),
        message: `admin: ${watch.brand} ${watch.reference} ${field} ${siNo(current)} -> ${siNo(next)} (${DEMO_OPERATOR})`,
        file: CATALOG_CSV_PATH,
        author: DEMO_OPERATOR,
        at: Date.now(),
        state: 'staged',
      },
      ...prev,
    ]);
    return { ok: true, changed: true, value: siNo(next) };
  }, []);

  // Promote runs the deploy timeline, and only folds the staged values into the
  // live catalog when it reaches the last step — the same lag the real site has,
  // where an edit is invisible until the rebuild finishes.
  const promote = useCallback<DemoContextValue['promote']>(() => {
    const pending = commits.filter((c) => c.state === 'staged');
    if (pending.length === 0) {
      return { ok: false, message: tr('Nada que publicar: el sitio está al día.', 'Nothing to promote — staging matches live.') };
    }

    const run: DeployRun = {
      id: Date.now(),
      startedAt: Date.now(),
      commitCount: pending.length,
      step: 0,
      done: false,
    };
    setDeploys((prev) => [run, ...prev]);

    DEPLOY_STEPS.forEach((_, index) => {
      if (index === 0) return;
      timers.current.push(
        setTimeout(() => {
          setDeploys((prev) => prev.map((d) => (d.id === run.id ? { ...d, step: index } : d)));
        }, index * STEP_MS)
      );
    });

    timers.current.push(
      setTimeout(() => {
        setOverrides((prev) => {
          const next = { ...prev };
          for (const commit of pending) {
            const patch = next[commit.watchId] ? { ...next[commit.watchId] } : {};
            if (commit.field === 'price') patch.priceUsd = Number(commit.to.replace(/[^0-9.]/g, ''));
            if (commit.field === 'status') patch.status = commit.to as Watch['status'];
            if (commit.field === 'hasBox') patch.hasBox = commit.to === 'SI';
            if (commit.field === 'hasPapers') patch.hasPapers = commit.to === 'SI';
            next[commit.watchId] = patch;
          }
          return next;
        });
        const promotedShas = new Set(pending.map((c) => c.sha));
        setCommits((prev) =>
          prev.map((c) => (promotedShas.has(c.sha) ? { ...c, state: 'promoted' } : c))
        );
        setDeploys((prev) =>
          prev.map((d) => (d.id === run.id ? { ...d, done: true, step: DEPLOY_STEPS.length - 1 } : d))
        );
        setGeneration((g) => g + 1);
      }, DEPLOY_STEPS.length * STEP_MS)
    );

    return {
      ok: true,
      message: tr(
        `Publicado: ${pending.length} cambio${pending.length === 1 ? '' : 's'}. El sitio se reconstruye solo y suele estar en vivo en unos minutos.`,
        `Promoted ${pending.length} change${pending.length === 1 ? '' : 's'}. The site rebuilds automatically and is usually live within a few minutes.`
      ),
    };
  }, [commits]);

  const stagePhoto = useCallback((watch: Watch, detail: string) => {
    const file = `public/images/watches/catalog/${watch.slug}.png`;
    setCommits((prev) => [
      {
        sha: fakeSha(),
        watchId: watch.id,
        slug: watch.slug,
        label: `${watch.brand} ${watch.model}`.trim(),
        field: 'photo',
        from: '—',
        to: detail,
        message: `admin: photo ${watch.slug} (${DEMO_OPERATOR})`,
        file,
        author: DEMO_OPERATOR,
        at: Date.now(),
        state: 'staged',
      },
      ...prev,
    ]);
  }, []);

  const revert = useCallback((sha: string) => {
    setCommits((prev) =>
      prev.map((c) => (c.sha === sha && c.state === 'staged' ? { ...c, state: 'reverted' } : c))
    );
  }, []);

  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore: the state below is cleared either way.
    }
    setOverrides({});
    setCommits([]);
    setDeploys([]);
    setGeneration((g) => g + 1);
    setResets((n) => n + 1);
  }, []);

  const value = useMemo<DemoContextValue>(
    () => ({ base: watches, live, commits, staged, deploys, generation, resets, edit, stagePhoto, promote, revert, reset }),
    [watches, live, commits, staged, deploys, generation, resets, edit, stagePhoto, promote, revert, reset]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}
