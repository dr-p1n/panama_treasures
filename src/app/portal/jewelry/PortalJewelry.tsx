'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { Silhouette, SILHOUETTES } from '@/components/Silhouettes';
import { JEWELRY_PLACEHOLDERS, type JewelryPlaceholder } from '@/data/jewelry-placeholder';
import { useDemo } from '../DemoState';
import { C } from '../ui';

// Jewelry and gemstones, laid out exactly like the watch catalog next door
// (photo tile · title and reference · live status · price · status · two flags)
// so the conversation is about the structure, not about stock we do not have yet.
//
// Honesty rules, because this is shown to the client: every row is invented
// placeholder data and says so; edits are kept in this browser tab only; there is
// no publish path, and the panel says "not built" instead of pretending the
// staging-and-promote flow exists for jewelry. It is not wired to D1, the
// public site, the sitemap or the schema layer.

type Field = 'price' | 'status' | 'hasBox' | 'hasCertificate';
type Edits = Record<string, Partial<Record<Field, string>>>;

const STORAGE_KEY = 'pt-portal-jewelry-demo';
const MIN_PRICE = 50;
const MAX_PRICE = 50000;

const STATUS_COLORS: Record<string, { fg: string; bg: string }> = {
  Available: { fg: '#1a7f37', bg: '#e6f4ea' },
  Reserved: { fg: '#9a6700', bg: '#fff4d6' },
  Sold: { fg: '#6e6e6e', bg: '#eee' },
};

export default function PortalJewelry() {
  const { t } = useLanguage();
  const { resets } = useDemo();
  const [query, setQuery] = useState('');
  const [edits, setEdits] = useState<Edits>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [restored, setRestored] = useState(false);

  // sessionStorage, like the watch demo: survives a reload mid-meeting, starts
  // clean in a new tab. Restored after mount so the server markup still hydrates.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) setEdits(JSON.parse(saved) as Edits);
    } catch {
      // Private mode or blocked storage: the demo just starts empty.
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(edits));
    } catch {
      // Not worth interrupting a demo over.
    }
  }, [restored, edits]);

  // "Reset demo" in the shell bumps `resets`; drop this module's edits with it.
  const firstReset = React.useRef(resets);
  useEffect(() => {
    if (resets === firstReset.current) return;
    firstReset.current = resets;
    setEdits({});
    setErrors({});
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore.
    }
  }, [resets]);

  const pendingCount = useMemo(
    () => Object.values(edits).reduce((n, perPiece) => n + Object.keys(perPiece).length, 0),
    [edits]
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = JEWELRY_PLACEHOLDERS;
    if (!q) return list;
    return list.filter((p) =>
      `${p.titleEs} ${p.titleEn} ${p.specEs} ${p.specEn} ${p.reference} ${p.status}`.toLowerCase().includes(q)
    );
  }, [query]);

  const save = (piece: JewelryPlaceholder, field: Field, value: string) => {
    const key = `${piece.id}:${field}`;
    if (field === 'price') {
      const raw = value.replace(/[$,\s]/g, '');
      const amount = Number(raw);
      if (!raw || !Number.isFinite(amount)) {
        setErrors((e) => ({ ...e, [key]: t('El precio debe ser numérico.', 'Price must be numeric.') }));
        return;
      }
      if (amount < MIN_PRICE || amount > MAX_PRICE) {
        setErrors((e) => ({
          ...e,
          [key]: t(
            `El precio debe estar entre $${MIN_PRICE} y $${MAX_PRICE.toLocaleString('en-US')}.`,
            `Price must be between $${MIN_PRICE} and $${MAX_PRICE.toLocaleString('en-US')}.`
          ),
        }));
        return;
      }
      value = String(Math.round(amount));
    }
    setErrors((e) => {
      const { [key]: _drop, ...rest } = e;
      return rest;
    });
    setEdits((prev) => {
      const original =
        field === 'price' ? String(piece.priceUsd)
        : field === 'status' ? piece.status
        : String(field === 'hasBox' ? piece.hasBox : piece.hasCertificate);
      const next = { ...(prev[piece.id] ?? {}) };
      if (value === original) delete next[field];
      else next[field] = value;
      const all = { ...prev, [piece.id]: next };
      if (Object.keys(next).length === 0) delete all[piece.id];
      return all;
    });
  };

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      <style>{ROW_CSS}</style>

      <div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <h1 style={{ fontSize: '1.45rem', margin: 0 }}>{t('Joyería y gemas', 'Jewelry & gemstones')}</h1>
          <span className="pt-jw-chip">{t('Maqueta · datos de ejemplo', 'Placeholder · sample data')}</span>
        </div>
        <p style={{ color: C.muted, fontSize: '0.85rem', margin: '6px 0 0', maxWidth: '72ch', lineHeight: 1.55 }}>
          {t(
            'La misma estructura que el catálogo de relojes: foto, título y referencia, estado, precio y dos casillas. Las piezas de abajo son inventadas — todavía no hay inventario de joyería cargado. Cambie un precio o un estado para ver cómo se comportaría.',
            'The same structure as the watch catalog: photo, title and reference, status, price and two flags. The pieces below are invented — no jewelry inventory has been loaded yet. Change a price or a status to see how it would behave.'
          )}
        </p>
      </div>

      <div className="pt-jw-banner" style={{ borderColor: pendingCount ? C.pending : C.border }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <strong style={{ color: pendingCount ? C.pending : C.muted, fontSize: '0.9rem' }}>
            {pendingCount
              ? t(`${pendingCount} cambio(s) en esta pestaña`, `${pendingCount} change(s) in this tab`)
              : t('Sin cambios', 'No changes')}
          </strong>
          <button type="button" disabled className="pt-jw-promote">
            {t('Publicar al sitio', 'Promote to live')}
          </button>
        </div>
        <p style={{ margin: '8px 0 0', fontSize: '0.75rem', color: C.muted, lineHeight: 1.5 }}>
          {t(
            'No construido: la publicación de joyería llega con el catálogo de joyería. Estos cambios solo existen en esta pestaña del navegador y no llegan a ningún sitio.',
            'Not built: publishing for jewelry arrives with the jewelry catalog. These changes exist only in this browser tab and reach no site.'
          )}
        </p>
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('Filtrar por tipo, metal, referencia o estado…', 'Filter by type, metal, reference or status…')}
        style={{ ...inputBase, maxWidth: '420px', padding: '9px 12px', fontSize: '0.85rem', background: C.panel }}
      />

      <div style={{ display: 'grid', gap: '10px' }}>
        {rows.map((piece) => (
          <Row key={piece.id} piece={piece} edits={edits[piece.id] ?? {}} errors={errors} onSave={save} />
        ))}
        {rows.length === 0 && (
          <p style={{ color: C.muted, fontSize: '0.85rem' }}>
            {t(`Ninguna pieza coincide con «${query}».`, `No pieces match “${query}”.`)}
          </p>
        )}
      </div>
    </div>
  );
}

function Row({
  piece,
  edits,
  errors,
  onSave,
}: {
  piece: JewelryPlaceholder;
  edits: Partial<Record<Field, string>>;
  errors: Record<string, string>;
  onSave: (piece: JewelryPlaceholder, field: Field, value: string) => void;
}) {
  const { t } = useLanguage();
  const statusLabel = (s: string) =>
    ({ Available: t('Disponible', 'Available'), Reserved: t('Reservado', 'Reserved'), Sold: t('Vendido', 'Sold') })[s] ?? s;
  const colors = STATUS_COLORS[piece.status];
  const [draft, setDraft] = useState(String(piece.priceUsd));
  const priceErr = errors[`${piece.id}:price`];

  // Resync the draft when the edit is cleared (Reset demo).
  useEffect(() => {
    setDraft(edits.price ?? String(piece.priceUsd));
  }, [edits.price, piece.priceUsd]);

  const pending = (field: Field) =>
    edits[field] !== undefined ? <span style={{ color: C.pending, fontSize: '0.65rem' }}>{t('en espera', 'pending')}</span> : null;

  const flag = (field: 'hasBox' | 'hasCertificate', label: string, initial: boolean) => {
    const checked = edits[field] !== undefined ? edits[field] === 'true' : initial;
    return (
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', color: C.muted }}>
        <input type="checkbox" checked={checked} onChange={(e) => onSave(piece, field, String(e.target.checked))} />
        {label}
        {pending(field)}
      </label>
    );
  };

  return (
    <div className="pt-jw-row">
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', minWidth: 0 }}>
        <div className="pt-jw-tile" title={t('Sin foto todavía', 'No photo yet')}>
          <Silhouette size={30} className="w-[30px] h-[30px] text-gold/60">
            {SILHOUETTES[piece.silhouette]}
          </Silhouette>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{t(piece.titleEs, piece.titleEn)}</div>
          <div style={{ color: C.muted, fontSize: '0.75rem' }}>
            {t(piece.specEs, piece.specEn)} · {piece.reference}
          </div>
          <span style={{ display: 'inline-block', marginTop: '4px', fontSize: '0.65rem', padding: '1px 6px', borderRadius: '3px', color: colors.fg, background: colors.bg }}>
            {t('en vivo: ', 'live: ')}
            {statusLabel(piece.status)}
          </span>
        </div>
      </div>

      <div>
        <div className="pt-jw-label">
          {t('Precio (USD)', 'Price (USD)')} {pending('price')}
        </div>
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => onSave(piece, 'price', draft.trim())}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            onSave(piece, 'price', draft.trim());
            e.currentTarget.blur();
          }}
          style={inputBase}
        />
        {priceErr && <div style={{ color: C.error, fontSize: '0.68rem', marginTop: '3px' }}>{priceErr}</div>}
      </div>

      <div>
        <div className="pt-jw-label">
          {t('Estado', 'Status')} {pending('status')}
        </div>
        <select
          value={edits.status ?? piece.status}
          onChange={(e) => onSave(piece, 'status', e.target.value)}
          style={inputBase}
        >
          <option value="Available">{statusLabel('Available')}</option>
          <option value="Reserved">{statusLabel('Reserved')}</option>
          <option value="Sold">{statusLabel('Sold')}</option>
        </select>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
        {flag('hasBox', t('Caja', 'Box'), piece.hasBox)}
        {flag('hasCertificate', t('Certificado', 'Certificate'), piece.hasCertificate)}
      </div>
    </div>
  );
}

const inputBase: React.CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  background: C.panelAlt,
  border: `1px solid ${C.border}`,
  borderRadius: '3px',
  color: C.text,
  fontSize: '0.8rem',
};

// Same grid as the watch row (src/app/admin/AdminCatalog.tsx), so the two tabs
// line up when switching between them in a meeting.
const ROW_CSS = `
  .pt-jw-row {
    display: grid; grid-template-columns: minmax(200px, 2fr) 150px 140px 150px; gap: 14px;
    align-items: center; background: ${C.panel}; border: 1px solid ${C.border};
    border-radius: 4px; padding: 10px 12px;
  }
  .pt-jw-tile {
    width: 56px; height: 56px; flex: 0 0 56px; background: ${C.panelAlt}; border-radius: 3px;
    display: flex; align-items: center; justify-content: center;
  }
  .pt-jw-label { font-size: 0.65rem; color: ${C.muted}; margin-bottom: 3px; display: flex; gap: 6px; align-items: center; }
  .pt-jw-chip {
    font-size: 0.62rem; letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap;
    padding: 3px 7px; border-radius: 3px; font-weight: 700;
    background: rgba(255,209,102,0.12); color: ${C.pending};
  }
  .pt-jw-banner { background: ${C.panel}; border: 1px solid ${C.border}; border-radius: 4px; padding: 12px 14px; }
  .pt-jw-promote {
    padding: 7px 16px; border-radius: 4px; border: 1px solid ${C.border}; background: transparent;
    color: ${C.muted}; font-weight: 600; font-size: 0.8rem; cursor: default;
  }
  @media (max-width: 820px) {
    .pt-jw-row { grid-template-columns: 1fr; align-items: stretch; gap: 10px; }
  }
`;
