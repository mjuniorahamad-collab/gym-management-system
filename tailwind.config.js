/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // ---------------------------------------------------------------------
      // Design tokens ("Lime Ink").
      //
      // The shell and Dashboard were rebuilt on these values, and every other
      // page inherits them because the primitives (.card/.btn/.badge/.input)
      // and the shared neutral + brand ramps below are re-pointed here instead
      // of being restyled page by page.
      //
      // `slate` is a warm-neutral ramp, not Tailwind's blue-slate, so the
      // hundreds of existing slate utilities land on the new surfaces: cream
      // paper in light, graphite in dark.
      // `indigo` is the brand ramp again (300/400 read on dark surfaces, 500/600
      // carry white text and focus rings).
      // `gold` is a deliberate third colour used only for brand rules, a mark by
      // the revenue figure and outlined "premium" chips — never as a fill.
      // ---------------------------------------------------------------------
      colors: {
        slate: {
          50: '#f7f8f2',
          100: '#f3f5ee',
          200: '#e0e4d6',
          300: '#c8cfbc',
          400: '#9aa394',
          500: '#6b7366',
          600: '#545c50',
          700: '#3a4138',
          800: '#1f2422',
          900: '#0f1112',
          950: '#08090a',
        },
        indigo: {
          50: '#f5fbdf',
          100: '#ecf9c4',
          200: '#ddf3a0',
          300: '#cdee78',
          400: '#bdea52',
          500: '#c6f24e',
          600: '#a9db2f',
          700: '#4f6d15',
          800: '#3f5a11',
          900: '#33480d',
          950: '#1f2b06',
        },
        violet: {
          500: '#bdea52',
          600: '#a9db2f',
        },
        gold: {
          DEFAULT: '#c6f24e',
          light: '#d9f87f',
          soft: 'rgba(198, 242, 78, 0.10)',
          'soft-dark': 'rgba(198, 242, 78, 0.12)',
        },
        // Secondary accent. Champagne is used only as a fine hairline and a
        // ring highlight — never as a fill — so it reads as metal trim next to
        // the lime, not as a second brand colour.
        champagne: {
          DEFAULT: '#e7d5a9',
          light: '#f4e9cd',
          deep: '#bfa568',
          soft: 'rgba(231, 213, 169, 0.12)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: [
          'Archivo',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(10, 12, 8, 0.04)',
        'card-hover': '0 18px 40px -24px rgba(0, 0, 0, 0.9)',
        glow: '0 14px 30px -14px rgba(198, 242, 78, 0.95)',
      },
      keyframes: {
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        'scale-in': 'scale-in 0.15s ease-out',
      },
    },
  },
  plugins: [],
}
