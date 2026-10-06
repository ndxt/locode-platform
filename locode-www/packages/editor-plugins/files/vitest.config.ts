import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shenbi/editor-plugin-files': path.resolve(__dirname, './src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(__dirname, '../api/src/index.ts'),
      '@shenbi/editor-core': path.resolve(__dirname, '../../editor-core/src/index.ts'),
      '@shenbi/editor-ui': path.resolve(__dirname, './src/test/mocks/editor-ui.tsx'),
      '@shenbi/i18n/core': path.resolve(__dirname, '../../i18n/src/core.ts'),
      '@shenbi/i18n': path.resolve(__dirname, '../../i18n/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
