import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monacoEditorMockId = path.resolve(__dirname, '../preview/src/test/monaco-editor.mock.ts');
const monacoWorkerMockId = path.resolve(__dirname, '../preview/src/test/monaco-worker.mock.ts');

export default defineConfig({
  plugins: [
    {
      name: 'applications-vitest-monaco-mocks',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'monaco-editor') {
          return monacoEditorMockId;
        }
        if (id.startsWith('monaco-editor/') && id.includes('?worker')) {
          return monacoWorkerMockId;
        }
        return null;
      },
    },
    react(),
  ],
  resolve: {
    alias: {
      '@shenbi/engine': path.resolve(__dirname, '../../packages/engine/src/index.ts'),
      '@shenbi/schema/ontology': path.resolve(
        __dirname,
        '../../packages/schema/contracts/ontology/index.ts',
      ),
      '@shenbi/schema': path.resolve(__dirname, '../../packages/schema/types/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
