/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      // Palette: neutral black, off-white, two golds in balance: champagne (#d2b787) for text and fills, dark gold (#a88460) for lines and glows. Nothing else (no warm brown-black, no olive or copper
      // gold, no tinted greys). The token NAMES are older than the palette ("navy" is black now); they stay
      // so the ~300 class names in the components do not change. Values live here and in src/styles/tailwind.css
      // (:root); change both together. WhatsApp green stays: it is that brand's colour, not ours.
      colors: {
        navy: {
          DEFAULT: '#0A0A0A', // the page: neutral black
          mid: '#111111',
          light: '#1A1A1A',
          lighter: '#222222',
        },
        // The lighter black, for mirror / liquid-glass surfaces only (headers, trays, bars that float over
        // content). Always translucent and blurred, with a pale edge; see .glass in tailwind.css.
        graphite: {
          DEFAULT: '#1C1C1E',
          hi: '#2A2A2D',
        },
        gold: {
          DEFAULT: '#d2b787',
          light: '#e6d6b4',
          dark: '#a88460',
          pale: '#ECDDBE',
        },
        // Rose gold: only for the special announcements (the campaign bar, entry screen and campaign page). The rest of the site stays champagne + dark gold.
        rosegold: {
          DEFAULT: '#e3a999',
          light: '#f3d2c6',
          dark: '#b76e79',
        },
        offwhite: {
          DEFAULT: '#F8F6F1',
          dark: '#222222',
          deeper: '#333333',
        },
        charcoal: {
          DEFAULT: '#A6A6A6',
          light: '#8F8F8F',
          muted: '#999999',
        },
      },
      // Two families site-wide. font-subhead is kept as its own token so the
      // h3 tier can be re-pointed later without touching 11 files again; it
      // sits on Nunito for now, separated from h1/h2 by size and weight.
      fontFamily: {
        display: ['var(--font-nunito)', 'Nunito', 'sans-serif'],
        subhead: ['var(--font-nunito)', 'Nunito', 'sans-serif'],
        sans: ['var(--font-roboto)', 'Roboto', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '1rem', letterSpacing: '0.15em' }],
        'display-sm': ['3rem', { lineHeight: '1.1', letterSpacing: '-0.01em' }],
        'display-md': ['4.5rem', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
        'display-lg': ['6rem', { lineHeight: '1', letterSpacing: '-0.03em' }],
        'display-xl': ['8rem', { lineHeight: '0.95', letterSpacing: '-0.03em' }],
      },
      letterSpacing: {
        'ultra': '0.4em',
        'wide-xl': '0.25em',
        'wide-lg': '0.15em',
        'wide-md': '0.1em',
      },
      borderRadius: {
        'organic': '60px 60px 60px 120px',
        '4xl': '2rem',
        '5xl': '2.5rem',
      },
      boxShadow: {
        'luxury': '0 20px 60px rgba(0, 0, 0, 0.12), 0 4px 20px rgba(168, 132, 96, 0.08)',
        'luxury-lg': '0 40px 80px rgba(0, 0, 0, 0.18), 0 8px 30px rgba(168, 132, 96, 0.1)',
        'gold': '0 4px 20px rgba(168, 132, 96, 0.3)',
        'navy': '0 4px 20px rgba(0, 0, 0, 0.4)',
        'glass': 'inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 10px 40px rgba(0, 0, 0, 0.45)',
      },
      transitionTimingFunction: {
        'luxury': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      animation: {
        'shimmer': 'shimmer 1.5s infinite',
        'revealUp': 'revealUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'pageIn': 'pageIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
    },
  },
  plugins: [],
};