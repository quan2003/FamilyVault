import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        fvBg: '#FAF6F0',
        fvPrimary: '#2F6690',
        fvPrimarySoft: '#E3EEF6',
        fvText: '#25201C',
        fvMuted: '#655C54',
        fvBorder: '#E9E1D6',
      },
    },
  },
  plugins: [],
};

export default config;

