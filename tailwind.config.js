/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // ---------------------------------------------------------------------
      // Design tokens ("Ink & Brass").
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
          50: '#faf9f6',
          100: '#f4f2ec',
          200: '#e8e4db',
          300: '#d3cec3',
          400: '#a8a29a',
          500: '#6e6b64',
          600: '#5d5952',
          700: '#42403b',
          800: '#26272c',
          900: '#141519',
          950: '#0b0c0f',
        },
        indigo: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        violet: {
          500: '#818cf8',
          600: '#6366f1',
        },
        gold: {
          DEFAULT: '#c9a227',
          light: '#e8c766',
          soft: 'rgba(201, 162, 39, 0.10)',
          'soft-dark': 'rgba(232, 199, 102, 0.12)',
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
        card: '0 1px 2px rgba(18, 19, 22, 0.04), 0 16px 34px -26px rgba(18, 19, 22, 0.35)',
        'card-hover': '0 2px 6px rgba(18, 19, 22, 0.06), 0 22px 44px -26px rgba(18, 19, 22, 0.4)',
        glow: '0 10px 30px -12px rgba(99, 102, 241, 0.5)',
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
