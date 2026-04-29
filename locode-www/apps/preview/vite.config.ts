import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiAgentDebugLogPlugin } from '../../scripts/ai-agent-debug-log-plugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/locode/shenbi/' : '/',
  plugins: [
    react(),
    tailwindcss(),
    aiAgentDebugLogPlugin(path.join(repoRoot, '.ai-debug', 'agent-turns')),
  ],
  server: {
    proxy: {
      '/apis/locode': {
        target: 'https://cloud.centit.com/locode/v2',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/apis\/locode/, '/api'),
      },
      // '/apis/locode': {
      //   target: 'http://192.168.134.250:30659',
      //   changeOrigin: true,
      //   rewrite: (path) => path.replace(/^\/apis\/locode/, '/apis'),
      // },
      // '/apis/locode': {
      //   target: 'http://192.168.133.23:8080',
      //   changeOrigin: true,
      //   rewrite: (path) => path.replace(/^\/apis\/locode/, '/apis'),
      // },
      // '/apis/locode': {
      //   target: 'http://localhost:8080',
      //   changeOrigin: true,
      //   rewrite: (path) => path.replace(/^\/apis\/locode/, '/apis'),
      // },
      '^/api(?:/|$)': {
        target: 'http://localhost:3100',
        changeOrigin: true,
      },
    },
  },
  appType: 'spa',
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
      '@shenbi/editor-plugin-flow-management': path.resolve(
        __dirname,
        '../../packages/editor-plugins/flow-management/src/index.ts',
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
      '@shenbi/editor-plugin-dictionary': path.resolve(
        __dirname,
        '../../packages/editor-plugins/dictionary/src/index.ts',
      ),
      '@shenbi/editor-plugin-permission': path.resolve(
        __dirname,
        '../../packages/editor-plugins/permission/src/index.ts',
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
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        'gateway-debug': path.resolve(__dirname, 'gateway-debug.html'),
      },
    },
  },
}));
