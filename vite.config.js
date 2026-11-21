import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The app lives in app/; shared rules in core/ are imported as "@core/...".
export default defineConfig({
  root: 'app',
  base: '/',
  plugins: [react()],
  resolve: { alias: { '@core': fileURLToPath(new URL('./core', import.meta.url)) } },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
});
