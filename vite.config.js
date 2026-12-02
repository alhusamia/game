import { defineConfig } from 'vite';

// multi-page app: the menu plus one page per game
export default defineConfig({
  base: './', // built files work from any folder or host
  server: { port: 5173, strictPort: true }, // fixed port = saved progress (localStorage) stays put between runs
  preview: { port: 5173, strictPort: true },
  build: {
    target: 'es2022', assetsDir: 'build', chunkSizeWarningLimit: 700, // three.js alone is ~580 kB
    rollupOptions: { input: { index: 'index.html', drift: 'drift.html', ember: 'ember.html', openworld: 'openworld.html', vanguard: 'vanguard.html' } },
  },
});
