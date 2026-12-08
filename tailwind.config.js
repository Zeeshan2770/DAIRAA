/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        // DAIRA Soft Azure. Names are kept from the first theme so every page re-themes at once:
        // forest = sapphire (primary actions, active navigation), sage = soft azure, gold = secondary accent, ivory = porcelain, charcoal = heading navy.
        forest: { DEFAULT: '#2058A5', 50: '#EAF2FF', 100: '#D8E8FF', 600: '#1B4B8C', 700: '#2058A5', 800: '#183B63', 900: '#0F2744' },
        charcoal: '#183B63',
        ivory: '#F7FAFF',
        sage: '#D8E8FF',
        azure: { DEFAULT: '#3478D4', light: '#649BE8', soft: '#D8E8FF', wash: '#EAF2FF' },
        gold: { DEFAULT: '#649BE8', light: '#D8E8FF', dark: '#2058A5' }, // dark = text-safe accent
        success: '#16A36A', warning: '#D99A25', danger: '#DC5B64',
      },
      fontFamily: {
        sans: ['var(--font-primary)'],
        display: ['var(--font-primary)'],
      },
      borderRadius: { glass: '1.25rem' },
      boxShadow: {
        glass: '0 8px 32px -10px rgba(32,88,165,0.16)',
        'glass-lg': '0 24px 64px -18px rgba(24,59,99,0.28)',
      },
    },
  },
  plugins: [],
};
