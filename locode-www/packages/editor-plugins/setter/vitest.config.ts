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
      i18next: path.resolve(__dirname, '../../i18n/node_modules/i18next'),
      '@shenbi/i18n': path.resolve(__dirname, '../../i18n/src/index.ts'),
      'react-i18next': path.resolve(__dirname, 'src/test/react-i18next.mock.tsx'),
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../api/src/index.ts'),
      '@shenbi/expression-input': path.resolve(__dirname, '../../expression-input/src/index.ts'),
      '@shenbi/monaco-tools': path.resolve(__dirname, 'src/test/monaco-tools.mock.tsx'),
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
