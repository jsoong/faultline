import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Forge serves Custom UI from a nested CDN path, so asset URLs must be relative.
  base: './',
  plugins: [react()],
  // The page shares types and the mock-mode logic with ../../src/core.
  server: { fs: { allow: ['../..'] } },
});
