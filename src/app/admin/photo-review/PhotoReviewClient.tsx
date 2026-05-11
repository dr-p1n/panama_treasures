'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { StagedPhoto } from './page';

const formatPrice = (usd: number) => `$${usd.toLocaleString('en-US')} USD`;

export default function PhotoReviewClient({ initialStaged }: { initialStaged: StagedPhoto[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staged, setStaged] = useState(initialStaged);

  async function act(action: 'approve' | 'reject', slug: string) {
    setError(null);
    setBusySlug(slug);
    try {
      const res = await fetch('/api/admin/photo-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slug }),
      });
      const data: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string')
          ? (data as { error: string }).error
          : `Request failed (${res.status})`;
        throw new Error(msg);
      }
      setStaged((prev) => prev.filter((p) => p.slug !== slug));
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setBusySlug(null);
    }
  }

  return (
    <main style={{ minHeight: '100vh', background: '#0a0e1a', color: '#f5f5f0', padding: '32px', fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ maxWidth: 1200, margin: '0 auto 32px' }}>
        <h1 style={{ fontSize: 28, fontWeight: 600, margin: 0 }}>Photo Review</h1>
        <p style={{ color: '#9aa', marginTop: 8, fontSize: 14 }}>
          Files in <code>public/images/watches/catalog/_staging/</code>. Approve to promote into <code>/catalog/</code>; reject to delete the staged file. Dev-only.
        </p>
      </header>

      {error && (
        <div style={{ maxWidth: 1200, margin: '0 auto 24px', padding: 12, background: '#3a1a1a', border: '1px solid #6a3030', borderRadius: 6 }}>
          {error}
        </div>
      )}

      {staged.length === 0 ? (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: 48, textAlign: 'center', border: '1px dashed #2a3045', borderRadius: 8, color: '#7a8090' }}>
          Nothing staged. Drop PNG files (named <code>&lt;slug&gt;.png</code>) into <code>public/images/watches/catalog/_staging/</code> to review them here.
        </div>
      ) : (
        <ul style={{ maxWidth: 1200, margin: '0 auto', listStyle: 'none', padding: 0, display: 'grid', gap: 24 }}>
          {staged.map((s) => (
            <li key={s.slug} style={{ background: '#11151f', border: '1px solid #1f2533', borderRadius: 8, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 16 }}>
                <div>
                  {s.watch ? (
                    <>
                      <div style={{ fontSize: 18, fontWeight: 600 }}>{s.watch.brand} · {s.watch.model}</div>
                      <div style={{ color: '#9aa', fontSize: 13, marginTop: 4 }}>
                        Ref. {s.watch.reference || '—'} · {s.watch.caseSizeMm}mm · {formatPrice(s.watch.priceUsd)}
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: 18, fontWeight: 600, color: '#caa' }}>Slug not in watches.ts: {s.slug}</div>
                  )}
                  <div style={{ color: '#5a6075', fontSize: 12, marginTop: 4, fontFamily: 'monospace' }}>{s.slug}.png</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => act('reject', s.slug)}
                    disabled={busySlug === s.slug || pending}
                    style={{ padding: '8px 16px', background: 'transparent', color: '#caa', border: '1px solid #6a3030', borderRadius: 4, cursor: busySlug === s.slug ? 'wait' : 'pointer', fontSize: 13 }}
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => act('approve', s.slug)}
                    disabled={busySlug === s.slug || pending}
                    style={{ padding: '8px 16px', background: '#1a4a2a', color: '#cef', border: '1px solid #2a6a3a', borderRadius: 4, cursor: busySlug === s.slug ? 'wait' : 'pointer', fontSize: 13, fontWeight: 600 }}
                  >
                    {busySlug === s.slug ? 'Working…' : 'Approve'}
                  </button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <PhotoFrame label={s.currentIsPlaceholder ? 'CURRENT (placeholder / new)' : 'CURRENT'} src={s.currentSrc} placeholder={s.currentIsPlaceholder} />
                <PhotoFrame label="STAGED" src={s.stagedSrc} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function PhotoFrame({ label, src, placeholder }: { label: string; src: string | null; placeholder?: boolean }) {
  return (
    <div>
      <div style={{ color: placeholder ? '#caa' : '#7a8090', fontSize: 11, letterSpacing: 1, marginBottom: 6, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ background: '#1a1f2e', aspectRatio: '1 / 1', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 4, overflow: 'hidden' }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={label} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        ) : (
          <span style={{ color: '#5a6075', fontSize: 12 }}>none</span>
        )}
      </div>
    </div>
  );
}
