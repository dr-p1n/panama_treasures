// Gold dust falling behind a Christmas campaign's heading. Decorative only: CSS does the motion, and it is hidden for
// visitors who ask for reduced motion. Positions come from the index, so server and browser draw the same flakes.
import React from 'react';

const FLAKES = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 61.8) % 100}%`,
  size: 2 + (i % 3) * 1.5,
  duration: 7 + (i % 7),
  delay: -((i * 1.7) % 13),
  drift: ((i % 5) - 2) * 14,
}));

export default function HolidaySnow() {
  return (
    <div className="holiday-snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span key={i} style={{ left: f.left, width: f.size, height: f.size, animationDuration: `${f.duration}s`, animationDelay: `${f.delay}s`, '--drift': `${f.drift}px` } as React.CSSProperties} />
      ))}
    </div>
  );
}
