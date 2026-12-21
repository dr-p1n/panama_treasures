import React, { useMemo } from 'react';
import { qrPath } from '@/lib/qr';

/** The QR of a certificate code, drawn here (no image service: the code never leaves the page). White with a quiet zone so a phone reads it on black. */
export default function QrCode({ text, label, size = 112 }: { text: string; label: string; size?: number }) {
  const q = useMemo(() => qrPath(text), [text]);
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${q.side} ${q.side}`} shapeRendering="crispEdges" className="flex-none rounded-lg bg-white">
      <path d={q.d} fill="#0E0D0B" />
    </svg>
  );
}
