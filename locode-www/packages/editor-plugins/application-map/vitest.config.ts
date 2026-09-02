import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      '@shenbi/application-map': path.resolve(__dirname, '../../application-map/src/index.ts'),
      '@shenbi/editor-core': path.resolve(__dirname, '../../editor-core/src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../api/src/index.ts'),
      '@shenbi/editor-ui': path.resolve(__dirname, '../../editor-ui/src/index.ts'),
      '@shenbi/i18n': path.resolve(__dirname, '../../i18n/src/index.ts'),
      '@shenbi/monaco-tools': path.resolve(__dirname, '../setter/src/test/monaco-tools.mock.tsx'),
      '@shenbi/schema': path.resolve(__dirname, '../../schema/types/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['../../editor-ui/src/test/setup.ts'],
  },
});
