import React from 'react';
import { watches } from '@/data/watches';
import AppImage from '@/components/ui/AppImage';

export const metadata = {
  robots: { index: false, follow: false },
};

const STATUS_STYLE: Record<string, string> = {
  Available: 'color:#1a7f37;background:#e6f4ea',
  Reserved: 'color:#9a6700;background:#fff4d6',
  Sold: 'color:#6e6e6e;background:#eee',
};

export default function AdminPage() {
  const sorted = [...watches].sort((a, b) => a.brand.localeCompare(b.brand));

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: '24px', background: '#0f0e0c', minHeight: '100vh', color: '#f8f6f1' }}>
      <h1 style={{ fontSize: '1.5rem', marginBottom: '4px' }}>Panama Treasures — Admin (Phase 1: read-only)</h1>
      <p style={{ color: '#999', marginBottom: '20px', fontSize: '0.85rem' }}>
        {sorted.length} watches. Editing lands in Phase 2.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '16px' }}>
        {sorted.map((w) => (
          <div key={w.id} style={{ background: '#1a1917', border: '1px solid rgba(201,169,110,0.15)', borderRadius: '4px', overflow: 'hidden' }}>
            <div style={{ position: 'relative', aspectRatio: '1 / 1', background: '#252422' }}>
              <AppImage src={w.images[0]} alt={`${w.brand} ${w.model}`} fill sizes="200px" className="object-cover" />
            </div>
            <div style={{ padding: '10px' }}>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{w.brand}</div>
              <div style={{ color: '#999', fontSize: '0.75rem', marginBottom: '6px' }}>{w.model} · {w.reference}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem' }}>${w.priceUsd.toLocaleString()}</span>
                <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '3px', ...parseStyle(STATUS_STYLE[w.status]) }}>
                  {w.status}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function parseStyle(css: string): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const rule of css.split(';')) {
    const [k, v] = rule.split(':');
    if (k && v) out[k.trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v.trim();
  }
  return out;
}
