import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Forge serves Custom UI from a nested CDN path, so asset URLs must be relative.
export default defineConfig({
  base: './',
  plugins: [react()],
});
