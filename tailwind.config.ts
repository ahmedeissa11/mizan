import type { Config } from 'tailwindcss';

/**
 * Warm-paper theme. The names are kept from the previous dark theme so the
 * component markup did not have to be rewritten: ink-* is surface, sand-* is
 * text, mint-* is the one accent.
 */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-ar)', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      },
      colors: {
        ink: { 950: '#F3EDDF', 900: '#F7F2E6', 850: '#FBF8F1', 800: '#EDE5D4', 700: '#E2DACA' },
        mint: { 300: '#0B5A40', 400: '#0E6A4C', 500: '#0E6A4C', 600: '#0A4C36' },
        sand: { 100: '#1B2421', 200: '#2A342E', 300: '#3C463F', 400: '#5E675F', 500: '#7C8479' },
        amber: { 100: '#6B4A12', 200: '#8A5A12', 300: '#8A5A12', 400: '#C79A45', 500: '#B8842F' },
        red: { 300: '#962B2B', 400: '#962B2B', 500: '#A63A3A' },
        cyan: { 300: '#2A5A6B', 500: '#3E7A8C' }
      },
      boxShadow: { card: '0 1px 0 0 rgba(255,255,255,0.55) inset' }
    }
  },
  plugins: []
};
export default config;
