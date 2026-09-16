import type { CSSProperties } from 'react';

// Shared tokens for the internal demo portal.
//
// Deliberately the same palette as src/app/admin/AdminCatalog.tsx: the portal
// wraps the real admin panel, and a demo that looks like a different product
// than the thing being sold is worth nothing.
export const C = {
  bg: '#0f0e0c',
  panel: '#1a1917',
  panelAlt: '#252422',
  border: 'rgba(201,169,110,0.15)',
  borderStrong: 'rgba(201,169,110,0.35)',
  gold: '#c9a96e',
  text: '#f8f6f1',
  muted: '#999',
  faint: '#6f6c66',
  ok: '#5fd08a',
  pending: '#ffd166',
  error: '#ff8a80',
  info: '#8ab4f8',
} as const;

export const panel: CSSProperties = {
  background: C.panel,
  border: `1px solid ${C.border}`,
  borderRadius: '6px',
  padding: '16px 18px',
};

export function money(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`;
}

export function shortDate(ms: number, lang: 'es' | 'en'): string {
  return new Date(ms).toLocaleDateString(lang === 'es' ? 'es-PA' : 'en-US', {
    day: 'numeric',
    month: 'short',
  });
}

export function timeAgo(ms: number, lang: 'es' | 'en'): string {
  const seconds = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (seconds < 60) return lang === 'es' ? `hace ${seconds}s` : `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return lang === 'es' ? `hace ${minutes} min` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return lang === 'es' ? `hace ${hours} h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  return lang === 'es' ? `hace ${days} d` : `${days}d ago`;
}
