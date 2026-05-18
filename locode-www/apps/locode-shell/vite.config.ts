import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/locode/shell/' : '/',
  server: {
    proxy: {
      '/apis/locode': {
        // target: 'http://192.168.134.250:30659',
        target: 'http://192.168.133.23:8080',
        // target: 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/apis\/locode/, '/apis'),
      },
    },
  },
  plugins: [react(), tailwindcss()],
  appType: 'spa',
  resolve: {
    alias: {
      '@shenbi/editor-core': path.resolve(__dirname, '../../packages/editor-core/src/index.ts'),
      '@shenbi/editor-plugin-api': path.resolve(
        __dirname,
        '../../packages/editor-plugins/api/src/index.ts',
      ),
      '@shenbi/editor-plugin-files': path.resolve(
        __dirname,
        '../../packages/editor-plugins/files/src/index.ts',
      ),
      '@shenbi/editor-plugin-workflow': path.resolve(
        __dirname,
        '../../packages/editor-plugins/workflow/src/index.ts',
      ),
      '@shenbi/editor-plugin-gitlab-sync': path.resolve(
        __dirname,
        '../../packages/editor-plugins/gitlab-sync/src/index.ts',
      ),
      '@shenbi/editor-plugin-setter': path.resolve(
        __dirname,
        '../../packages/editor-plugins/setter/src/index.ts',
      ),
      '@shenbi/expression-input': path.resolve(
        __dirname,
        '../../packages/expression-input/src/index.ts',
      ),
      '@shenbi/editor-plugin-shadow-docs-viewer': path.resolve(
        __dirname,
        '../../packages/editor-plugins/shadow-docs-viewer/src/index.ts',
      ),
      '@shenbi/editor-plugin-dictionary': path.resolve(
        __dirname,
        '../../packages/editor-plugins/dictionary/src/index.ts',
      ),
      '@shenbi/editor-plugin-permission': path.resolve(
        __dirname,
        '../../packages/editor-plugins/permission/src/index.ts',
      ),
      '@shenbi/engine': path.resolve(__dirname, '../../packages/engine/src/index.ts'),
      '@shenbi/i18n': path.resolve(__dirname, '../../packages/i18n/src/index.ts'),
      '@shenbi/schema': path.resolve(__dirname, '../../packages/schema/types/index.ts'),
      '@shenbi/editor-ui/context-schema-editor': path.resolve(
        __dirname,
        '../../packages/editor-ui/src/context-schema-editor.tsx',
      ),
      '@shenbi/editor-ui': path.resolve(__dirname, '../../packages/editor-ui/src/index.ts'),
      '@shenbi/editor-plugin-gateway': path.resolve(
        __dirname,
        '../../packages/editor-plugins/gateway/src/index.ts',
      ),
      '@shenbi/editor-plugin-page-canvas': path.resolve(
        __dirname,
        '../../packages/editor-plugins/page-canvas/src/index.ts',
      ),
    },
  },
}));
