import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@shenbi/schema/ontology': path.resolve(
        __dirname,
        '../../schema/contracts/ontology/index.ts',
      ),
      '@shenbi/schema': path.resolve(__dirname, '../../schema/types/index.ts'),
      '@shenbi/expression-tools': path.resolve(__dirname, '../../expression-tools/src/index.ts'),
      '@shenbi/vditor-tools': path.resolve(__dirname, '../../vditor-tools/src/index.ts'),
      '@shenbi/editor-plugin-admin': path.resolve(__dirname, './src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../api/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
