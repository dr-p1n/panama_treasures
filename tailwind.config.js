/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#0A0A0A',
          mid: '#111111',
          light: '#1A1A1A',
          lighter: '#222222',
        },
        gold: {
          DEFAULT: '#D4B483',
          light: '#DCC088',
          dark: '#A8864A',
          pale: '#E8D9B8',
        },
        offwhite: {
          DEFAULT: '#F8F6F1',
          dark: '#222222',
          deeper: '#333333',
        },
        charcoal: {
          DEFAULT: '#A8A5A0',
          light: '#97948F',
          muted: '#999999',
        },
      },
      // Two families site-wide. font-subhead is kept as its own token so the
      // h3 tier can be re-pointed later without touching 11 files again; it
      // sits on Nunito for now, separated from h1/h2 by size and weight.
      fontFamily: {
        display: ['Nunito', 'sans-serif'],
        subhead: ['Nunito', 'sans-serif'],
        sans: ['Roboto', 'sans-serif'],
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
        'luxury': '0 20px 60px rgba(10, 22, 40, 0.12), 0 4px 20px rgba(201, 169, 110, 0.08)',
        'luxury-lg': '0 40px 80px rgba(10, 22, 40, 0.18), 0 8px 30px rgba(201, 169, 110, 0.1)',
        'gold': '0 4px 20px rgba(201, 169, 110, 0.3)',
        'navy': '0 4px 20px rgba(10, 22, 40, 0.4)',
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