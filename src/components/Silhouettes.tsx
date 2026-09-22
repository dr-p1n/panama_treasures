// Solid gold silhouettes for the "How it works" steps on /precious-metals and
// /sell-to-us. Filled shapes rather than the stroked line icons on /services:
// at 44px a filled shape reads as a picture of the object, an outline reads as
// a glyph.
//
// Shared rather than copied into each page because both pages describe the same
// counter — a piece weighed, an offer made, cash paid — and the two that
// overlap (scale, coins) should be the same picture on both.
//
// Decorative only: every step is named in text beside its silhouette, so the
// wrapper hides them from assistive tech.
import React from 'react';

// Defaults to the 44px step size; the buy/sell table on the homepage passes a
// smaller one. Filled shapes survive going small better than the stroked icons
// they replaced there, but keep any new shape simple enough to read at 20px.
export const Silhouette = ({
  children,
  size = 44,
  className = 'w-11 h-11 mb-5 text-gold/70',
}: {
  children: React.ReactNode;
  size?: number;
  className?: string;
}) => (
  <div className={className} aria-hidden="true">
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      {children}
    </svg>
  </div>
);

export type SilhouetteName =
  | 'ring'
  | 'scale'
  | 'quote'
  | 'coins'
  | 'necklace'
  | 'envelope'
  | 'loupe'
  | 'bullion'
  | 'coin'
  | 'watch'
  | 'gem';

export const SILHOUETTES: Record<SilhouetteName, React.ReactNode> = {
  // A signed ring: crown-cut stone above a band drawn as a filled donut.
  ring: (
    <>
      <path d="M12 2.4l3.5 2.7-1.1 6.4H9.6L8.5 5.1z" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 9.6a6.2 6.2 0 100 12.4 6.2 6.2 0 000-12.4zm0 2.6a3.6 3.6 0 110 7.2 3.6 3.6 0 010-7.2z"
      />
    </>
  ),
  // Balance scale — the piece weighed and tested in front of you.
  scale: (
    <>
      <path d="M11.1 2.6h1.8v18.8h-1.8z" />
      <path d="M6.4 21.4h11.2V23H6.4z" />
      <path d="M3 6.4h18V8H3z" />
      <circle cx="12" cy="4.4" r="1.7" />
      <path d="M5.6 8h.9v2.2h-.9z" />
      <path d="M17.5 8h.9v2.2h-.9z" />
      <path d="M2 10.2h8a4 4 0 01-8 0z" />
      <path d="M14 10.2h8a4 4 0 01-8 0z" />
    </>
  ),
  // A written quote with its corner turned down.
  quote: (
    <>
      <path d="M5 2h8.6L20 8.4V22H5a1 1 0 01-1-1V3a1 1 0 011-1z" />
      <path d="M13.6 2h6.4v6.4z" opacity="0.4" />
    </>
  ),
  // Cash on the counter: a stack of coins, brightest on top.
  coins: (
    <>
      <ellipse cx="12" cy="17.6" rx="8.4" ry="3.1" opacity="0.55" />
      <ellipse cx="12" cy="13.2" rx="8.4" ry="3.1" opacity="0.75" />
      <ellipse cx="12" cy="8.8" rx="8.4" ry="3.1" />
    </>
  ),
  // A closed chain with a pendant drop. The chain has to be a closed circle:
  // an open arc leaves two ends pointing up and the whole thing reads as a
  // bull's head.
  necklace: (
    <>
      <circle cx="12" cy="9.6" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 14.6l4.8 3.6-1.6 4.6H8.8l-1.6-4.6z" />
    </>
  ),
  // An envelope for the request that starts the process. The flap has to be a
  // hole punched with evenodd — drawn as a lower-opacity triangle on top of the
  // filled body it is gold on gold, and the whole thing reads as a rectangle.
  envelope: (
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M2.4 5.6h19.2a1 1 0 011 1v10.8a1 1 0 01-1 1H2.4a1 1 0 01-1-1V6.6a1 1 0 011-1zM4.2 8L12 14l7.8-6z"
    />
  ),
  // Three cast bars stacked two-and-one. Each body carries a top face at half
  // opacity: the faces sit beside the bodies rather than on top of them, so the
  // opacity reads as a second plane instead of disappearing into gold-on-gold,
  // and the 1-unit band between the top bar and the row below keeps the three
  // from merging into one silhouette at 26px.
  bullion: (
    <>
      <path d="M10 6.2h4l1.2 1.6H8.8z" opacity="0.5" />
      <path d="M8.8 7.8h6.4l1.4 6.2H7.4z" />
      <path d="M3.6 13.4h4l1.2 1.6H2.4z" opacity="0.5" />
      <path d="M2.4 15h6.4l1.4 6.2H1z" />
      <path d="M16.4 13.4h4l1.2 1.6h-6.4z" opacity="0.5" />
      <path d="M15.2 15h6.4l1.4 6.2h-9.2z" />
    </>
  ),
  // A single struck coin, face on. The rim is a thin ring punched with evenodd
  // — a plain disc reads as a dot at this size. One coin against the stack of
  // three used for the coins row, so the two are still told apart.
  coin: (
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2.4a9.6 9.6 0 100 19.2 9.6 9.6 0 000-19.2zm0 2a7.6 7.6 0 110 15.2 7.6 7.6 0 010-15.2zm0 1.6a6 6 0 100 12 6 6 0 000-12z"
    />
  ),
  // A watch on a strap: case and two lugs, kept blunt so it survives at 20px.
  watch: (
    <>
      <path d="M9 1.8h6v4.6H9z" />
      <path d="M9 17.6h6v4.6H9z" />
      <circle cx="12" cy="12" r="6.6" />
    </>
  ),
  // A brilliant cut, seen face on.
  gem: <path d="M7 3h10l4 5.4-9 12.6-9-12.6z" />,
  // A loupe — what in-person verification actually looks like across the
  // counter. Lens as a filled donut so the glass stays open.
  loupe: (
    <>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.4 1.8a8.6 8.6 0 100 17.2 8.6 8.6 0 000-17.2zm0 2.8a5.8 5.8 0 110 11.6 5.8 5.8 0 010-11.6z"
      />
      <path d="M15.9 17.9l2-2 4.5 4.5a1.4 1.4 0 01-2 2z" />
    </>
  ),
};
