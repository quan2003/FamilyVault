import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        fvBg: '#FAF6F0',
        fvSurface: '#FFFFFF',
        fvPrimary: '#2F6690',
        fvPrimaryDark: '#1F4B6E',
        fvPrimarySoft: '#E3EEF6',
        fvSage: '#2E7D5B',
        fvSageSoft: '#E6F4EC',
        fvAmber: '#B76E1D',
        fvAmberSoft: '#FDF3E4',
        fvRose: '#B84A42',
        fvRoseSoft: '#FBECEB',
        fvText: '#25201C',
        fvMuted: '#6D645B',
        fvBorder: '#E9E1D6',
      },
      boxShadow: {
        soft: '0 2px 10px rgba(37, 32, 28, 0.04)',
        card: '0 8px 24px -4px rgba(37, 32, 28, 0.06), 0 2px 6px -1px rgba(37, 32, 28, 0.03)',
      },
    },
  },
  plugins: [],
};

export default config;
