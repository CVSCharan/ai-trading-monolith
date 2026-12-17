import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'src/**/*.{ts,tsx}'),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Semantic surfaces (mirrors the CSS vars in index.css)
        surface: {
          0: 'var(--surface-0)',
          1: 'var(--surface-1)',
          2: '#1e293b',
          3: '#334155',
        },
        success: '#10b981',
        danger: '#f43f5e',
        warning: '#f59e0b',
        info: '#38bdf8',
        paper: '#fbbf24',
      },
      fontSize: {
        // Dense table/metadata scale
        '3xs': ['0.625rem', { lineHeight: '0.875rem' }],
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
    },
  },
  plugins: [],
};
