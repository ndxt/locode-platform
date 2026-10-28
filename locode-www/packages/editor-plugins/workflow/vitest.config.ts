import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      i18next: path.resolve(__dirname, '../../i18n/node_modules/i18next'),
      'react-i18next': path.resolve(__dirname, '../setter/src/test/react-i18next.mock.tsx'),
      '@shenbi/editor-core': path.resolve(__dirname, '../../editor-core/src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../api/src/index.ts'),
      '@shenbi/editor-plugin-setter': path.resolve(__dirname, '../setter/src/index.ts'),
      '@shenbi/editor-ui/canvas-controls': path.resolve(
        __dirname,
        '../../editor-ui/src/canvas-controls.ts',
      ),
      '@shenbi/editor-ui/validation': path.resolve(
        __dirname,
        '../../editor-ui/src/diagnostics/validation-message.ts',
      ),
      '@shenbi/editor-ui/json-document-editor': path.resolve(
        __dirname,
        '../../editor-ui/src/ui/JsonDocumentEditor.tsx',
      ),
      '@shenbi/editor-ui/workbench-navigation': path.resolve(
        __dirname,
        '../../editor-ui/src/ui/WorkbenchNavigation.tsx',
      ),
      '@shenbi/editor-ui': path.resolve(__dirname, '../../editor-ui/src/index.ts'),
      '@shenbi/i18n/core': path.resolve(__dirname, '../../i18n/src/core.ts'),
      '@shenbi/i18n': path.resolve(__dirname, '../../i18n/src/index.ts'),
      '@shenbi/monaco-tools': path.resolve(__dirname, '../setter/src/test/monaco-tools.mock.tsx'),
      '@shenbi/schema/ontology': path.resolve(
        __dirname,
        '../../schema/contracts/ontology/index.ts',
      ),
      '@shenbi/schema': path.resolve(__dirname, '../../schema/types/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    globals: true,
    setupFiles: ['../../editor-ui/src/test/setup.ts'],
  },
});
