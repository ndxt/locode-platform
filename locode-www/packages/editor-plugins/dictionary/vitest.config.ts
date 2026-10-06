import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@shenbi\/editor-plugin-admin$/,
        replacement: path.resolve(__dirname, '../admin/src/typecheck-shim.ts'),
      },
      {
        find: '@shenbi/editor-plugin-api',
        replacement: path.resolve(__dirname, '../api/src/index.ts'),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
