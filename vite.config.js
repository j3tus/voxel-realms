import { defineConfig } from 'vite';
import fs from 'node:fs';
const APP_VERSION = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version; // the single source of truth

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  build: {
    outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 900,
    rollupOptions: {
      // a missing import is only a warning by default, and ships a game that cannot start: fail the build instead
      onwarn(warning, warn) { if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message); warn(warning); },
      output: { manualChunks(id) { // three.js is ~700 kB and almost never changes: its own long-cached file, so a game update re-downloads only the small app chunk
      if (id.includes('node_modules/three/')) return 'three';
      if (id.includes('node_modules/')) return 'vendor';
    } } },
  },
  worker: { format: 'es' },
  test: { testTimeout: 30000 }, // simulation tests are slow on small machines such as a Raspberry Pi
  server: { port: 5173, host: true, proxy: { '/api': 'http://localhost:8080', '/ws': { target: 'ws://localhost:8080', ws: true }, '/info': 'http://localhost:8080' } },
});
