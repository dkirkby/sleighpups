import { defineConfig } from 'vite';

// Relative base so dist/ works from any folder or static host.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
});
