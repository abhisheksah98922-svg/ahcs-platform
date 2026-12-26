/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // AHCS 2.0 Design System — Board 08 Authoritative Palette
        navy: {
          DEFAULT: '#0B2342',
          deep: '#07172C',
          light: '#14355E',
          muted: '#244A75',
        },
        teal: {
          DEFAULT: '#00B38F',
          hover: '#009E7E',
          dark: '#00876C',
          bright: '#00D2A8',
          cyan: '#36C5D8',
        },
        mint: {
          DEFAULT: '#E6F7F2',
          soft: '#F0FBF8',
          border: '#BEE9DC',
        },
        mist: {
          DEFAULT: '#F5F8FC',
          alt: '#EEF4FA',
          border: '#DFE7F0',
        },
        // Semantic aliases kept backward-compatible
        primary: {
          DEFAULT: '#0B2342',
          light: '#14355E',
          dark: '#07172C',
        },
        secondary: {
          DEFAULT: '#1769AA',
          light: '#2884CD',
          dark: '#104F82',
        },
        accent: {
          DEFAULT: '#00B38F',
          light: '#00D2A8',
          dark: '#00876C',
        },
        canvas: {
          DEFAULT: '#F5F8FC',
          subtle: '#EEF4FA',
        },
        card: {
          DEFAULT: '#FFFFFF',
          subtle: '#F8FBFE',
        },
        content: {
          primary: '#172B4D',
          secondary: '#64748B',
          muted: '#8A99AD',
        },
        border: {
          soft: '#DFE7F0',
          DEFAULT: '#DFE7F0',
          focus: '#00B38F',
        },
        status: {
          success: '#16865C',
          warning: '#D99A24',
          error: '#DC2626',
        },
        ahcs: {
          navy: '#0B2342',
          'navy-dark': '#07172C',
          teal: '#00B38F',
          mint: '#E6F7F2',
          mist: '#F5F8FC',
          blue: '#1769AA',
          cyan: '#36C5D8',
          surface: '#FFFFFF',
          canvas: '#F5F8FC',
          border: '#DFE7F0',
        },
      },
      fontFamily: {
        sans: [
          'var(--font-inter)',
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        'subtle': '0 1px 3px 0 rgba(11, 35, 66, 0.05), 0 1px 2px -1px rgba(11, 35, 66, 0.04)',
        'card': '0 6px 20px -4px rgba(11, 35, 66, 0.08), 0 2px 6px -2px rgba(11, 35, 66, 0.04)',
        'card-hover': '0 14px 32px -6px rgba(11, 35, 66, 0.14), 0 4px 10px -2px rgba(0, 179, 143, 0.08)',
        'id-card': '0 22px 45px -12px rgba(11, 35, 66, 0.28), 0 8px 18px -6px rgba(0, 179, 143, 0.16)',
        'elevated': '0 12px 28px -4px rgba(11, 35, 66, 0.12)',
      },
      keyframes: {
        'float-soft': {
          '0%, 100%': { transform: 'translateY(0px) rotate(-2deg)' },
          '50%': { transform: 'translateY(-8px) rotate(-1.5deg)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'float-soft': 'float-soft 6s ease-in-out infinite',
        'fade-up': 'fade-up 0.55s ease-out both',
      },
    },
  },
  plugins: [],
};
