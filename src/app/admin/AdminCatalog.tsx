'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Watch } from '@/data/watches';
import AppImage from '@/components/ui/AppImage';

// Editing model, mirroring the local tool (scripts/admin-ui/app.js): one field at
// a time, saved the moment it changes, each save a commit on the staging branch.
// Nothing reaches the live site until "Promote to live".
//
// The rows render build-time data, so a saved edit is shown as "pending" rather
// than folded into the row — the value here only catches up after a promote and
// the deploy that follows it.

type Field = 'price' | 'status' | 'hasBox' | 'hasPapers';
type SaveState = 'idle' | 'saving' | 'pending' | 'error';

interface StagingStatus {
  branchExists: boolean;
  aheadBy: number;
  files: { path: string; status: string }[];
  commits: { sha: string; message: string; author: string; date: string }[];
  stagingBranch?: string;
}

interface FieldState {
  value: string;
  state: SaveState;
  message?: string;
}

const STATUS_COLORS: Record<string, { fg: string; bg: string }> = {
  Available: { fg: '#1a7f37', bg: '#e6f4ea' },
  Reserved: { fg: '#9a6700', bg: '#fff4d6' },
  Sold: { fg: '#6e6e6e', bg: '#eee' },
};

const C = {
  bg: '#0f0e0c',
  panel: '#1a1917',
  panelAlt: '#252422',
  border: 'rgba(201,169,110,0.15)',
  gold: '#c9a96e',
  text: '#f8f6f1',
  muted: '#999',
  error: '#ff8a80',
  pending: '#ffd166',
};

export default function AdminCatalog({ watches }: { watches: Watch[] }) {
  const [query, setQuery] = useState('');
  const [fields, setFields] = useState<Record<string, FieldState>>({});
  const [staging, setStaging] = useState<StagingStatus | null>(null);
  const [stagingError, setStagingError] = useState<string | null>(null);
  const [promoting, setPromoting] = useState(false);
  const [promoteMessage, setPromoteMessage] = useState<string | null>(null);

  const refreshStaging = useCallback(async () => {
    try {
      const response = await fetch('/admin/api/promote', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) {
        setStagingError(body.message || `Could not read staging status (HTTP ${response.status}).`);
        return;
      }
      setStagingError(null);
      setStaging(body as StagingStatus);
    } catch (error) {
      setStagingError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  useEffect(() => {
    void refreshStaging();
  }, [refreshStaging]);

  const save = useCallback(
    async (watch: Watch, field: Field, value: string | boolean) => {
      const key = `${watch.id}:${field}`;
      setFields((prev) => ({ ...prev, [key]: { value: String(value), state: 'saving' } }));

      try {
        const response = await fetch(`/admin/api/watches/${encodeURIComponent(watch.id)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ field, value }),
        });
        const body = await response.json();

        if (!response.ok) {
          setFields((prev) => ({
            ...prev,
            [key]: {
              value: String(value),
              state: 'error',
              message: body.message || `HTTP ${response.status}`,
            },
          }));
          return;
        }

        setFields((prev) => ({
          ...prev,
          [key]: {
            value: String(body.value ?? value),
            state: 'pending',
            message: body.changed ? undefined : body.message,
          },
        }));
        void refreshStaging();
      } catch (error) {
        setFields((prev) => ({
          ...prev,
          [key]: {
            value: String(value),
            state: 'error',
            message: error instanceof Error ? error.message : String(error),
          },
        }));
      }
    },
    [refreshStaging]
  );

  const promote = useCallback(async () => {
    setPromoting(true);
    setPromoteMessage(null);
    try {
      const response = await fetch('/admin/api/promote', { method: 'POST' });
      const body = await response.json();
      setPromoteMessage(body.message || (response.ok ? 'Promoted.' : `HTTP ${response.status}`));
      if (response.ok) void refreshStaging();
    } catch (error) {
      setPromoteMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setPromoting(false);
    }
  }, [refreshStaging]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...watches].sort(
      (a, b) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model)
    );
    if (!q) return sorted;
    return sorted.filter((w) =>
      `${w.brand} ${w.model} ${w.reference} ${w.status}`.toLowerCase().includes(q)
    );
  }, [watches, query]);

  const pendingCount = staging?.aheadBy ?? 0;

  return (
    <div
      style={{
        fontFamily: 'system-ui, sans-serif',
        padding: '24px',
        background: C.bg,
        minHeight: '100vh',
        color: C.text,
      }}
    >
      <h1 style={{ fontSize: '1.5rem', marginBottom: '4px' }}>Panama Treasures — Admin</h1>
      <p style={{ color: C.muted, marginBottom: '16px', fontSize: '0.85rem' }}>
        {watches.length} watches. Edits are saved to the staging branch immediately and go live when
        you promote.
      </p>

      <StagingBanner
        staging={staging}
        error={stagingError}
        pendingCount={pendingCount}
        promoting={promoting}
        promoteMessage={promoteMessage}
        onPromote={promote}
      />

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter by brand, model, reference or status…"
        style={{
          width: '100%',
          maxWidth: '420px',
          margin: '20px 0 14px',
          padding: '9px 12px',
          background: C.panel,
          border: `1px solid ${C.border}`,
          borderRadius: '4px',
          color: C.text,
          fontSize: '0.85rem',
        }}
      />

      <style>{ROW_CSS}</style>

      <div style={{ display: 'grid', gap: '10px' }}>
        {filtered.map((watch) => (
          <WatchRow key={watch.id} watch={watch} fields={fields} onSave={save} />
        ))}
        {filtered.length === 0 && (
          <p style={{ color: C.muted, fontSize: '0.85rem' }}>No watches match “{query}”.</p>
        )}
      </div>
    </div>
  );
}

function StagingBanner({
  staging,
  error,
  pendingCount,
  promoting,
  promoteMessage,
  onPromote,
}: {
  staging: StagingStatus | null;
  error: string | null;
  pendingCount: number;
  promoting: boolean;
  promoteMessage: string | null;
  onPromote: () => void;
}) {
  if (error) {
    return (
      <div style={{ ...bannerStyle, borderColor: C.error, color: C.error }}>
        Staging status unavailable: {error}
      </div>
    );
  }
  if (!staging) {
    return <div style={{ ...bannerStyle, color: C.muted }}>Checking staging…</div>;
  }

  const hasPending = pendingCount > 0;
  return (
    <div style={{ ...bannerStyle, borderColor: hasPending ? C.pending : C.border }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
        <strong style={{ color: hasPending ? C.pending : C.muted, fontSize: '0.9rem' }}>
          {hasPending
            ? `${pendingCount} pending change${pendingCount === 1 ? '' : 's'} on staging`
            : 'No pending changes — staging matches the live site'}
        </strong>
        <button
          onClick={onPromote}
          disabled={promoting || !hasPending}
          style={{
            padding: '7px 16px',
            borderRadius: '4px',
            border: `1px solid ${hasPending ? C.gold : C.border}`,
            background: hasPending ? C.gold : 'transparent',
            color: hasPending ? '#1a1917' : C.muted,
            fontWeight: 600,
            fontSize: '0.8rem',
            cursor: promoting || !hasPending ? 'default' : 'pointer',
            opacity: promoting ? 0.6 : 1,
          }}
        >
          {promoting ? 'Promoting…' : 'Promote to live'}
        </button>
      </div>

      {promoteMessage && (
        <p style={{ margin: '10px 0 0', fontSize: '0.8rem', color: C.text }}>{promoteMessage}</p>
      )}

      {staging.commits.length > 0 && (
        <ul
          style={{ margin: '10px 0 0', paddingLeft: '18px', color: C.muted, fontSize: '0.75rem' }}
        >
          {staging.commits.slice(0, 8).map((commit) => (
            <li key={commit.sha}>{commit.message.split('\n')[0]}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WatchRow({
  watch,
  fields,
  onSave,
}: {
  watch: Watch;
  fields: Record<string, FieldState>;
  onSave: (watch: Watch, field: Field, value: string | boolean) => void;
}) {
  const get = (field: Field) => fields[`${watch.id}:${field}`];
  const colors = STATUS_COLORS[watch.status] ?? STATUS_COLORS.Available;
  const liveStatus = get('status')?.value ?? watch.status;

  return (
    <div className="pt-admin-row">
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', minWidth: 0 }}>
        <div
          style={{
            position: 'relative',
            width: '56px',
            height: '56px',
            flex: '0 0 56px',
            background: C.panelAlt,
            borderRadius: '3px',
            overflow: 'hidden',
          }}
        >
          <AppImage
            src={watch.images[0]}
            alt={`${watch.brand} ${watch.model}`}
            fill
            sizes="56px"
            className="object-cover"
          />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{watch.brand}</div>
          <div style={{ color: C.muted, fontSize: '0.75rem' }}>
            {watch.model} · {watch.reference}
          </div>
          <span
            style={{
              display: 'inline-block',
              marginTop: '4px',
              fontSize: '0.65rem',
              padding: '1px 6px',
              borderRadius: '3px',
              color: colors.fg,
              background: colors.bg,
            }}
          >
            live: {watch.status}
          </span>
        </div>
      </div>

      <PriceField watch={watch} state={get('price')} onSave={onSave} />

      <FieldCell label="Status" state={get('status')}>
        <select
          defaultValue={liveStatus}
          onChange={(e) => onSave(watch, 'status', e.target.value)}
          style={inputStyle}
        >
          <option value="Available">Available</option>
          <option value="Reserved">Reserved</option>
          <option value="Sold">Sold</option>
        </select>
      </FieldCell>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
        <ToggleField
          watch={watch}
          field="hasBox"
          label="Box"
          initial={watch.hasBox}
          state={get('hasBox')}
          onSave={onSave}
        />
        <ToggleField
          watch={watch}
          field="hasPapers"
          label="Papers"
          initial={watch.hasPapers}
          state={get('hasPapers')}
          onSave={onSave}
        />
      </div>
    </div>
  );
}

function PriceField({
  watch,
  state,
  onSave,
}: {
  watch: Watch;
  state?: FieldState;
  onSave: (watch: Watch, field: Field, value: string | boolean) => void;
}) {
  const [draft, setDraft] = useState(String(watch.priceUsd));
  // Enter and blur both commit, so track what was last sent to keep one edit
  // from posting twice. A failed save stays resendable at the same value.
  const lastSent = useRef(String(watch.priceUsd));

  const commit = () => {
    const value = draft.trim();
    if (!value) return;
    if (value === lastSent.current && state?.state !== 'error') return;
    lastSent.current = value;
    onSave(watch, 'price', value);
  };

  return (
    <FieldCell label="Price (USD)" state={state}>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          // Commit directly rather than relying on blur() to round-trip back
          // through onBlur — it does not, on every browser.
          e.preventDefault();
          commit();
          e.currentTarget.blur();
        }}
        style={inputStyle}
      />
    </FieldCell>
  );
}

function ToggleField({
  watch,
  field,
  label,
  initial,
  state,
  onSave,
}: {
  watch: Watch;
  field: 'hasBox' | 'hasPapers';
  label: string;
  initial: boolean;
  state?: FieldState;
  onSave: (watch: Watch, field: Field, value: string | boolean) => void;
}) {
  const checked = state ? state.value === 'SI' || state.value === 'true' : initial;

  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '0.75rem',
        color: C.muted,
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onSave(watch, field, e.target.checked)}
      />
      {label}
      <StateDot state={state} />
    </label>
  );
}

function FieldCell({
  label,
  state,
  children,
}: {
  label: string;
  state?: FieldState;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div
        style={{
          fontSize: '0.65rem',
          color: C.muted,
          marginBottom: '3px',
          display: 'flex',
          gap: '6px',
          alignItems: 'center',
        }}
      >
        {label}
        <StateDot state={state} />
      </div>
      {children}
      {state?.state === 'error' && (
        <div style={{ color: C.error, fontSize: '0.68rem', marginTop: '3px' }}>{state.message}</div>
      )}
    </div>
  );
}

function StateDot({ state }: { state?: FieldState }) {
  if (!state) return null;
  if (state.state === 'saving')
    return <span style={{ color: C.muted, fontSize: '0.65rem' }}>saving…</span>;
  if (state.state === 'error')
    return <span style={{ color: C.error, fontSize: '0.65rem' }}>failed</span>;
  if (state.state === 'pending') {
    return (
      <span style={{ color: C.pending, fontSize: '0.65rem' }}>{state.message ?? 'pending'}</span>
    );
  }
  return null;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  background: C.panelAlt,
  border: `1px solid ${C.border}`,
  borderRadius: '3px',
  color: C.text,
  fontSize: '0.8rem',
};

// The row is the one piece of this page that needs a breakpoint: on a phone the
// four editing columns have to stack instead of scrolling off the right edge.
const ROW_CSS = `
  .pt-admin-row {
    display: grid;
    grid-template-columns: minmax(200px, 2fr) 150px 140px 150px;
    gap: 14px;
    align-items: center;
    background: ${C.panel};
    border: 1px solid ${C.border};
    border-radius: 4px;
    padding: 10px 12px;
  }
  @media (max-width: 820px) {
    .pt-admin-row {
      grid-template-columns: 1fr;
      align-items: stretch;
      gap: 10px;
    }
  }
`;

const bannerStyle: React.CSSProperties = {
  background: C.panel,
  border: `1px solid ${C.border}`,
  borderRadius: '4px',
  padding: '12px 14px',
};
