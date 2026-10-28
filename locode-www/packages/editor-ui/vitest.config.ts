import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      'react-i18next': path.resolve(__dirname, './src/test/react-i18next.tsx'),
      '@shenbi/engine': path.resolve(__dirname, '../engine/src/index.ts'),
      '@shenbi/editor-core': path.resolve(__dirname, '../editor-core/src/index.ts'),
      '@shenbi/editor-ui/context-schema-editor': path.resolve(
        __dirname,
        './src/context-schema-editor.tsx',
      ),
      '@shenbi/editor-ui/validation': path.resolve(
        __dirname,
        './src/diagnostics/validation-message.ts',
      ),
      '@shenbi/editor-ui/workbench-navigation': path.resolve(
        __dirname,
        './src/ui/WorkbenchNavigation.tsx',
      ),
      '@shenbi/editor-ui': path.resolve(__dirname, './src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../editor-plugins/api/src/index.ts'),
      '@shenbi/editor-plugin-files': path.resolve(
        __dirname,
        '../editor-plugins/files/src/index.ts',
      ),
      '@shenbi/editor-plugin-setter': path.resolve(
        __dirname,
        '../editor-plugins/setter/src/index.ts',
      ),
      '@shenbi/monaco-tools': path.resolve(
        __dirname,
        '../editor-plugins/setter/src/test/monaco-tools.mock.tsx',
      ),
      '@shenbi/expression-input': path.resolve(__dirname, '../expression-input/src/index.ts'),
      '@shenbi/schema/ontology': path.resolve(__dirname, '../schema/contracts/ontology/index.ts'),
      '@shenbi/schema': path.resolve(__dirname, '../schema/types/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
