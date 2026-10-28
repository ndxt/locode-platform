import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../api/src/index.ts'),
      '@shenbi/editor-plugin-files': path.resolve(__dirname, '../files/src/index.ts'),
      '@shenbi/editor-plugin-logic-flow': path.resolve(__dirname, '../logic-flow/src/index.ts'),
      '@shenbi/editor-plugin-page-canvas': path.resolve(__dirname, '../page-canvas/src/index.ts'),
      '@shenbi/editor-plugin-setter': path.resolve(__dirname, '../setter/src/index.ts'),
      '@shenbi/editor-ui/validation': path.resolve(
        __dirname,
        '../../editor-ui/src/diagnostics/validation-message.ts',
      ),
      '@shenbi/editor-ui/workbench-navigation': path.resolve(
        __dirname,
        '../../editor-ui/src/ui/WorkbenchNavigation.tsx',
      ),
      '@shenbi/editor-ui': path.resolve(__dirname, '../../editor-ui/src/index.ts'),
      '@shenbi/i18n/core': path.resolve(__dirname, '../../i18n/src/core.ts'),
      '@shenbi/i18n': path.resolve(__dirname, '../../i18n/src/index.ts'),
      '@shenbi/schema/ontology': path.resolve(
        __dirname,
        '../../schema/contracts/ontology/index.ts',
      ),
      '@shenbi/schema': path.resolve(__dirname, '../../schema/types/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
