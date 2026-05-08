import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const validationExpressionMonacoEditorId = path.resolve(
  __dirname,
  'src/test/validation-expression-monaco-editor.mock.tsx',
);

export default defineConfig({
  plugins: [
    {
      name: 'preview-vitest-monaco-editor-mock',
      enforce: 'pre',
      resolveId(id, importer) {
        if (
          id.endsWith('ValidationExpressionMonacoEditor') &&
          importer?.includes('packages/editor-plugins/dictionary')
        ) {
          return validationExpressionMonacoEditorId;
        }
        return null;
      },
    },
    react(),
  ],
  resolve: {
    alias: {
      '@shenbi/ai-contracts': path.resolve(__dirname, '../../packages/ai-contracts/src/index.ts'),
      '@shenbi/editor-core': path.resolve(__dirname, '../../packages/editor-core/src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(
        __dirname,
        '../../packages/editor-plugins/api/src/index.ts',
      ),
      '@shenbi/editor-plugin-files': path.resolve(
        __dirname,
        '../../packages/editor-plugins/files/src/index.ts',
      ),
      '@shenbi/editor-plugin-gateway': path.resolve(
        __dirname,
        '../../packages/editor-plugins/gateway/src/index.ts',
      ),
      '@shenbi/editor-plugin-page-canvas': path.resolve(
        __dirname,
        '../../packages/editor-plugins/page-canvas/src/index.ts',
      ),
      '@shenbi/editor-plugin-setter': path.resolve(
        __dirname,
        '../../packages/editor-plugins/setter/src/index.ts',
      ),
      '@shenbi/expression-input': path.resolve(
        __dirname,
        '../../packages/expression-input/src/index.ts',
      ),
      '@shenbi/editor-plugin-ai-chat': path.resolve(
        __dirname,
        '../../packages/editor-plugins/ai-chat/src/index.ts',
      ),
      '@shenbi/editor-plugin-ai-chat-agent': path.resolve(
        __dirname,
        '../../packages/editor-plugins/ai-chat-agent/src/index.ts',
      ),
      '@shenbi/editor-plugin-database-er': path.resolve(
        __dirname,
        '../../packages/editor-plugins/database-er/src/index.ts',
      ),
      '@shenbi/editor-plugin-shadow-docs-viewer': path.resolve(
        __dirname,
        '../../packages/editor-plugins/shadow-docs-viewer/src/index.ts',
      ),
      '@shenbi/engine': path.resolve(__dirname, '../../packages/engine/src/index.ts'),
      '@shenbi/i18n': path.resolve(__dirname, '../../packages/i18n/src/index.ts'),
      '@shenbi/schema': path.resolve(__dirname, '../../packages/schema/types/index.ts'),
      '@shenbi/editor-ui/context-schema-editor': path.resolve(
        __dirname,
        '../../packages/editor-ui/src/context-schema-editor.tsx',
      ),
      '@shenbi/editor-ui': path.resolve(__dirname, '../../packages/editor-ui/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
