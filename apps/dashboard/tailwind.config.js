const path = require('path');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [path.join(__dirname, 'src/**/*.{html,ts}')],
  theme: {
    extend: {
      colors: {
        tv: {
          black:       '#08080a',
          dark:        '#0e0e12',
          surface:     '#141418',
          elevated:    '#1c1c22',
          border:      '#2a2a35',
          'border-hi': '#3a3a48',
          gold:        '#c8a96e',
          'gold-light':'#d9bf90',
          'gold-dim':  '#8a7048',
          blue:        '#4a90d9',
          'blue-dim':  '#2a5490',
          text:        '#e8e8f0',
          muted:       '#6b6b82',
          faint:       '#3a3a48',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      letterSpacing: {
        military: '0.18em',
      },
      backgroundImage: {
        'dot-pattern': 'radial-gradient(rgba(200,169,110,0.06) 1px, transparent 1px)',
        'gold-gradient': 'linear-gradient(135deg, #c8a96e 0%, #d9bf90 50%, #a8893e 100%)',
        'dark-gradient': 'linear-gradient(180deg, #0e0e12 0%, #08080a 100%)',
      },
      backgroundSize: {
        'dot-lg': '24px 24px',
      },
      animation: {
        'slide-in-right': 'slideInRight 0.25s ease-out',
        'fade-in': 'fadeIn 0.2s ease-out',
      },
      keyframes: {
        slideInRight: { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        fadeIn: { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
    },
  },
  plugins: [],
};
