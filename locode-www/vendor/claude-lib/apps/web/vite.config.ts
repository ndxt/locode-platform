import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(appDir, '../..');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: '@local/claude-code-agent-web-ui/styles.css',
        replacement: resolve(workspaceRoot, 'packages/web-ui/src/styles.css'),
      },
      {
        find: /^@local\/claude-code-agent-core\/browser$/,
        replacement: resolve(workspaceRoot, 'packages/core/src/browser.ts'),
      },
      {
        find: /^@local\/claude-code-agent-core$/,
        replacement: resolve(workspaceRoot, 'packages/core/src/index.ts'),
      },
      {
        find: /^@local\/claude-code-agent-runtime\/browser$/,
        replacement: resolve(workspaceRoot, 'packages/node/src/browser.ts'),
      },
      {
        find: /^@local\/claude-code-agent-runtime$/,
        replacement: resolve(workspaceRoot, 'packages/node/src/browser.ts'),
      },
      {
        find: /^@local\/claude-code-agent-web-ui$/,
        replacement: resolve(workspaceRoot, 'packages/web-ui/src/index.ts'),
      },
      {
        find: /^@local\/claude-code-agent-web$/,
        replacement: resolve(workspaceRoot, 'packages/web/src/index.ts'),
      },
    ],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.WEB_API_ORIGIN ?? 'http://127.0.0.1:3100',
        changeOrigin: true,
      },
    },
  },
});
