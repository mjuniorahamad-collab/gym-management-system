/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // ---------------------------------------------------------------------
      // Design tokens ("Carbon & Acid").
      //
      // The shell and Dashboard were rebuilt on these values, and every other
      // page inherits them because the primitives (.card/.btn/.badge/.input)
      // and the shared neutral + brand ramps below are re-pointed here instead
      // of being restyled page by page.
      //
      // `slate` is a green-tinted graphite ramp, not Tailwind's blue-slate, so
      // the hundreds of existing slate utilities land on the new surfaces.
      // `indigo` is the acid-lime brand ramp: 300/400 read on dark surfaces,
      // 500/600 are deep olive so white text and focus rings stay legible.
      // `violet` keeps its gradient partners inline with the brand.
      // ---------------------------------------------------------------------
      colors: {
        slate: {
          50: '#f7f7f2',
          100: '#efefe7',
          200: '#e1e2d8',
          300: '#c7c9bd',
          400: '#969b90',
          500: '#767c70',
          600: '#585e53',
          700: '#3d4239',
          800: '#252a23',
          900: '#141814',
          950: '#0a0c0a',
        },
        indigo: {
          50: '#fafdee',
          100: '#f2fad3',
          200: '#e5f4a4',
          300: '#d6ee74',
          400: '#c6e451',
          500: '#7e9a15',
          600: '#67800f',
          700: '#50660c',
          800: '#42550b',
          900: '#36460a',
          950: '#1c2505',
        },
        violet: {
          500: '#56680d',
          600: '#47560b',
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
        card: '0 1px 2px rgba(18, 24, 16, 0.04), 0 16px 34px -26px rgba(18, 24, 16, 0.4)',
        'card-hover': '0 2px 6px rgba(18, 24, 16, 0.06), 0 22px 44px -26px rgba(18, 24, 16, 0.45)',
        glow: '0 10px 30px -12px rgba(190, 228, 85, 0.5)',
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
