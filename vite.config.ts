import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Базовый путь для GitHub Pages: https://<логин>.github.io/go-fish-game/
  base: '/go-fish-game/',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/game/**'],
      reporter: ['text', 'lcov'],
    },
  },
});
