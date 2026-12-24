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
        canvas: '#0A0A0A',
        surface: '#111111',
        elevated: '#1A1A1A',
        line: '#262626',
        input: '#0A0A0A',
        accent: {
          DEFAULT: '#FFFFFF',
          hover: '#E5E5E5',
        },
        ink: {
          DEFAULT: '#FFFFFF',
          muted: '#A1A1AA',
        },
        success: {
          DEFAULT: '#22C55E',
          light: '#4ADE80',
        },
        danger: {
          DEFAULT: '#EF4444',
          light: '#F87171',
        },
      },
    },
  },
  plugins: [],
};
