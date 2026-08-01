/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@core': path.resolve(__dirname, 'core') } },
  build: {
    target: 'es2020',
    // Protocol drivers and the audit engine are pulled in by the settings and
    // health screens only; keeping them out of the entry chunk means the helm
    // paints from a much smaller download.
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  test: {
    // jsdom for the UI/state tests; the core protocol tests are environment-free.
    environment: 'jsdom',
    include: ['core/__tests__/**/*.test.ts', 'src/__tests__/**/*.test.{ts,tsx}'],
    setupFiles: ['src/__tests__/setup.ts'],
    restoreMocks: true,
  },
});
