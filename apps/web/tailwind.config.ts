/** @type {import('tailwindcss').Config} */
const config = {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        hasp: {
          ice: '#D4EAFF',
          mist: '#C5E4FF',
          periwinkle: '#C9D5FF',
          lilac: '#D7B2FF',
          orchid: '#C997FA',
          ink: '#171A21',
          obsidian: '#11131A',
        },
      },
    },
  },
  plugins: [],
};

export default config;
