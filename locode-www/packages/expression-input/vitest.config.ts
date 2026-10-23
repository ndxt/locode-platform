import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@shenbi/schema/ontology': fileURLToPath(
        new URL('../schema/contracts/ontology/index.ts', import.meta.url),
      ),
      '@shenbi/schema': fileURLToPath(new URL('../schema/types/index.ts', import.meta.url)),
      '@shenbi/i18n': fileURLToPath(new URL('../i18n/src/index.ts', import.meta.url)),
    },
  },
});
