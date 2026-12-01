import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://madvillainism.github.io',
  base: '/ScoutingGems',
  vite: {
    plugins: [tailwindcss()],
  },
});