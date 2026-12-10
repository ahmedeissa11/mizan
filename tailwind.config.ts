import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-ar)', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      },
      colors: {
        ink: { 950: '#070B10', 900: '#0B1118', 850: '#0F1620', 800: '#141D29', 700: '#1C2836' },
        mint: { 400: '#34D399', 500: '#10B981', 600: '#059669' },
        accent: { 300: '#93C5FD', 400: '#60A5FA', 500: '#3B82F6', 600: '#2563EB' },
        sand: { 100: '#F5F7F6', 300: '#C7D0CE', 500: '#8A9895' }
      },
      boxShadow: { card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 12px 32px -12px rgba(0,0,0,0.6)' }
    }
  },
  plugins: []
};
export default config;
