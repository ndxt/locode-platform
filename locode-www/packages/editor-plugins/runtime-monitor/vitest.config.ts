import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@shenbi/editor-plugin-api': path.resolve(directory, '../api/src/index.ts'),
      '@shenbi/editor-plugin-admin': path.resolve(directory, '../admin/src/index.ts'),
      '@shenbi/editor-plugin-ai-usage': path.resolve(directory, '../ai-usage/src/index.ts'),
      '@shenbi/editor-plugin-project-stats': path.resolve(
        directory,
        '../project-stats/src/index.ts',
      ),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
