import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    // The vendored agent workspace consumes the host application's shared
    // translations. Resolve that package explicitly so focused vendor UI tests
    // exercise the same labels as the root monorepo.
    alias: {
      '@shenbi/i18n/core': fileURLToPath(new URL('../../packages/i18n/src/core.ts', import.meta.url)),
      '@shenbi/i18n': fileURLToPath(new URL('../../packages/i18n/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
