/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#14100D',
        surface: '#1C1713',
        elevated: '#261F1A',
        line: '#2E2620',
        input: '#120E0B',
        accent: {
          DEFAULT: '#C89B6E',
          hover: '#D8AF85',
        },
        ink: {
          DEFAULT: '#F3ECE4',
          muted: '#A89A8E',
        },
        sage: {
          DEFAULT: '#7FA67A',
          light: '#A8C4A4',
        },
        terracotta: {
          DEFAULT: '#C76D5E',
          light: '#E09689',
        },
      },
    },
  },
  plugins: [],
};
