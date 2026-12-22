// A tropical Christmas strip under the campaign heading: two decorated palm trees around Santa's workshop on the beach.
// Plain inline SVG (no image files), decorative only. The twinkle is CSS and stops for visitors who ask for reduced motion.
import React from 'react';

/** Where each frond ends, from the crown at (60, 52). */
const FRONDS = [
  'M60 52C45 30 22 30 6 52C24 44 42 46 60 52Z',
  'M60 52C38 44 18 56 12 80C28 62 44 56 60 52Z',
  'M60 52C50 24 34 12 14 14C36 22 48 36 60 52Z',
  'M60 52C70 24 86 12 106 14C84 22 72 36 60 52Z',
  'M60 52C75 30 98 30 114 52C96 44 78 46 60 52Z',
  'M60 52C82 44 102 56 108 80C92 62 76 56 60 52Z',
];
const BULBS: [number, number][] = [[20, 46], [38, 45], [28, 64], [32, 23], [88, 23], [82, 45], [100, 46], [92, 64], [58, 92], [64, 112], [56, 132]];
const ORNAMENTS: [number, number, string][] = [[24, 58, '#c8373f'], [46, 56, '#d2b787'], [74, 56, '#dfe6ee'], [96, 58, '#c8373f']];

function Palm({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 120 170" className="holiday-palm" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M54 166C62 130 62 92 58 54h6c8 38 8 78 2 112z" fill="#8a6844" />
      <path d="M56 150h12M58 132h11M59 114h10M59 96h9M59 78h8" stroke="#5e4630" strokeWidth="2" />
      {FRONDS.map((d, i) => <path key={d} d={d} fill={i % 2 ? '#2f6b45' : '#3d8257'} />)}
      <path d="M58 56Q70 72 57 92T63 112T56 140" fill="none" stroke="#7f8894" strokeWidth="0.8" />
      <path d="M20 46Q29 70 38 45M82 45Q91 70 100 46" fill="none" stroke="#7f8894" strokeWidth="0.8" />
      {ORNAMENTS.map(([x, y, c]) => (
        <g key={x}><path d={`M${x} ${y - 9}v5`} stroke="#b9c0ca" /><circle cx={x} cy={y} r="4.5" fill={c} /><circle cx={x - 1.4} cy={y - 1.5} r="1.2" fill="#fff" opacity="0.8" /></g>
      ))}
      {BULBS.map(([x, y], i) => (
        <circle key={`${x}-${y}`} className="holiday-spark" style={{ animationDelay: `${-(i % 2) * 0.9}s` }} cx={x} cy={y} r="2.6" fill={i % 2 ? '#dfe6ee' : '#ffffff'} />
      ))}
      <path d="M60 34l3.5 8.5 9 .7-6.9 5.9 2.2 8.9-7.8-4.9-7.8 4.9 2.2-8.9-6.9-5.9 9-.7z" fill="#f1d9a6" />
    </svg>
  );
}

/** Santa's workshop, beach edition: a thatched hut with candy posts, a warm window, presents and a surfboard. */
function Workshop() {
  return (
    <svg viewBox="0 0 220 170" className="holiday-hut">
      <path d="M10 166Q110 148 210 166z" fill="#caa978" />
      <rect x="52" y="84" width="116" height="76" fill="#6b4a32" />
      <path d="M52 100h116M52 116h116M52 132h116M52 148h116" stroke="#543823" strokeWidth="1.5" />
      <path d="M28 90L110 34l82 56z" fill="#b8934f" />
      <path d="M28 90l10-6 8 10 10-10 10 10 10-10 10 10 10-10 12 10 12-10 10 10 10-10 10 10 10-10 10 10 8-10 14 6" fill="#a37f3f" />
      {[58, 158].map((x) => (
        <g key={x}><rect x={x} y="92" width="6" height="68" fill="#f5f2ec" /><path d={`M${x} 100l6 -6M${x} 114l6 -6M${x} 128l6 -6M${x} 142l6 -6M${x} 156l6 -6`} stroke="#c8373f" strokeWidth="3" /></g>
      ))}
      <rect x="94" y="112" width="32" height="48" rx="16" fill="#2f6b45" />
      <circle cx="110" cy="128" r="6" fill="none" stroke="#3d8257" strokeWidth="4" /><circle cx="110" cy="122" r="2" fill="#c8373f" />
      {[72, 134].map((x) => (
        <g key={x}><rect x={x} y="108" width="16" height="18" fill="#ffe2a3" /><path d={`M${x + 8} 108v18M${x} 117h16`} stroke="#6b4a32" strokeWidth="1.5" /></g>
      ))}
      <rect x="78" y="70" width="64" height="18" rx="3" fill="#f5f2ec" />
      <text x="110" y="83" textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="1.5" fill="#8c2a30">TALLER</text>
      {/* Santa's hat left on the roof. */}
      <path d="M100 40C104 20 122 14 134 30C124 27 120 32 120 40z" fill="#c8373f" /><rect x="96" y="38" width="28" height="7" rx="3.5" fill="#fff" /><circle cx="135" cy="31" r="4.5" fill="#fff" />
      <path d="M38 86Q70 104 110 92T182 86" fill="none" stroke="#7f8894" />
      {[46, 62, 78, 94, 126, 142, 158, 174].map((x, i) => (
        <circle key={x} className="holiday-spark" style={{ animationDelay: `${-(i % 2) * 0.9}s` }} cx={x} cy={[93, 96, 98, 95, 92, 93, 94, 91][i]} r="3" fill={i % 2 ? '#dfe6ee' : '#ffffff'} />
      ))}
      {/* Presents and a surfboard. */}
      <rect x="26" y="142" width="22" height="20" fill="#c8373f" /><path d="M37 142v20M26 151h22" stroke="#f1d9a6" strokeWidth="3" />
      <rect x="44" y="150" width="16" height="13" fill="#dfe6ee" /><path d="M52 150v13" stroke="#2f6b45" strokeWidth="3" />
      <path d="M186 90c10 18 10 52 0 74c-10-22-10-56 0-74z" fill="#f5f2ec" /><path d="M186 92v70" stroke="#c8373f" strokeWidth="3" />
    </svg>
  );
}

export default function HolidayScene() {
  return (
    <div className="holiday-scene" aria-hidden="true">
      <Palm />
      <Workshop />
      <Palm flip />
    </div>
  );
}
