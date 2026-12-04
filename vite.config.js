import { defineConfig } from 'vite';

// the game page, plus index.html sending the site root to it
export default defineConfig({
  base: './', // built files work from any folder or host
  server: { port: 5173, strictPort: true }, // fixed port = saved progress (localStorage) stays put between runs
  preview: { port: 5173, strictPort: true },
  build: {
    target: 'es2022', assetsDir: 'build', chunkSizeWarningLimit: 950, // one page: three.js (~580 kB) and the game share one bundle
    rollupOptions: { input: { index: 'index.html', vanguard: 'vanguard.html' } },
  },
});
