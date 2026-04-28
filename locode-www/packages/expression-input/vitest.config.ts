import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@shenbi/schema': fileURLToPath(new URL('../schema/types/index.ts', import.meta.url)),
    },
  },
});
