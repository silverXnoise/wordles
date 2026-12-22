import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The site is served from the root of its own domain,
// https://wordle.foldingtable.games/. Set BASE_PATH to serve it from a
// subfolder instead (for example /wordles/).
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        bot: resolve(import.meta.dirname, 'bot.html'),
      },
    },
  },
  worker: { format: 'es' },
  server: {
    // Polling makes file watching work on Windows bind mounts in Docker.
    watch: process.env.VITE_POLL ? { usePolling: true, interval: 300 } : undefined,
  },
  test: { environment: 'node' },
});
